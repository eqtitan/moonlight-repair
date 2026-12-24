"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { generateTicketCode } from "@/lib/ticket-code"
import { buildStatusSms } from "@/lib/twilio"
import { getSettings } from "@/lib/settings"
import { logAudit } from "@/lib/audit"
import { encryptNullable } from "@/lib/crypto"
import { computeWarrantyExpiry } from "@/lib/warranty"
import { sendEmailComm, sendSmsComm } from "@/lib/notify"
import { shouldSendReviewRequest, buildReviewRequestSms, buildReviewRequestEmail } from "@/lib/review-request"
import { buildTicketChecklistItems } from "@/lib/checklist"
import type { TicketStatus } from "@/generated/prisma/enums"
import { requireUser } from "@/lib/auth"
import { publicUrl } from "@/lib/public-url"
import { quoteBreakdown } from "@/lib/quote"
import { commitsStock, tracksStock } from "@/lib/stock"
import { formatCurrency } from "@/lib/utils"
import { readReferralSourceId } from "@/lib/referral-source-db"

export async function createTicketAction(formData: FormData) {
  await requireUser()
  const customerId = formData.get("customerId") as string | null
  const firstName = (formData.get("newCustomerFirstName") as string)?.trim() || ""
  const lastName = (formData.get("newCustomerLastName") as string)?.trim() || ""
  const fullName = `${firstName} ${lastName}`.trim()

  const newPhone = (formData.get("newCustomerPhone") as string)?.trim() || ""

  let finalCustomerId = customerId

  // Create customer inline if needed
  if (!customerId) {
    if (!firstName || !lastName) return { error: "First and last name are required" }
    if (newPhone.replace(/\D/g, "").length < 7) return { error: "A phone number is required" }
    const newCustomer = await prisma.customer.create({
      data: {
        name: fullName,
        firstName,
        lastName,
        phone: newPhone,
        email: (formData.get("newCustomerEmail") as string)?.trim() || null,
        smsOptIn: formData.get("newCustomerSmsOptIn") === "on",
        referralSourceId: (await readReferralSourceId(formData, "newCustomerReferralSourceId")) ?? null,
      },
    })
    finalCustomerId = newCustomer.id
  }

  if (!finalCustomerId) return { error: "Customer is required" }

  const title = (formData.get("title") as string)?.trim()
  if (!title) return { error: "Issue title is required" }

  // Browsers submit textarea line breaks as CRLF; store plain newlines.
  const reportedIssue = (formData.get("reportedIssue") as string)?.replace(/\r\n/g, "\n").trim() || null
  const conditionNotes = (formData.get("conditionNotes") as string)?.trim() || null
  const newPassword = (formData.get("customerPassword") as string)?.trim() || null

  // Reuse a device the customer brought in before, or create one.
  const existingDeviceId = (formData.get("existingDeviceId") as string) || ""
  const deviceType = (formData.get("deviceType") as string)?.trim()
  let deviceId: string | null = null

  if (existingDeviceId) {
    const device = await prisma.device.findUnique({ where: { id: existingDeviceId }, select: { customerId: true } })
    if (!device || device.customerId !== finalCustomerId) return { error: "That device belongs to a different customer" }
    // Keep the stored PIN unless a new one was entered at the counter.
    if (newPassword) {
      await prisma.device.update({ where: { id: existingDeviceId }, data: { customerPassword: encryptNullable(newPassword) } })
    }
    deviceId = existingDeviceId
  } else if (deviceType) {
    const device = await prisma.device.create({
      data: {
        customerId: finalCustomerId,
        type: deviceType,
        brand: (formData.get("deviceBrand") as string)?.trim() || null,
        model: (formData.get("deviceModel") as string)?.trim() || null,
        serialNumber: (formData.get("serialNumber") as string)?.trim() || null,
        // Also kept on the device so an older build (rollback) still prints them.
        reportedIssue,
        conditionNotes,
        customerPassword: encryptNullable(newPassword),
      },
    })
    deviceId = device.id
  }

  // Generate unique ticket code
  let ticketCode = generateTicketCode()
  let attempts = 0
  while (attempts < 10) {
    const existing = await prisma.ticket.findUnique({ where: { ticketCode } })
    if (!existing) break
    ticketCode = generateTicketCode()
    attempts++
  }
  if (attempts === 10) return { error: "Could not generate unique ticket code — please try again" }

  const { warranty_days_default, intake_terms_version } = await getSettings(["warranty_days_default", "intake_terms_version"])
  const warrantyDays = parseInt(warranty_days_default ?? "") || 0

  const ticket = await prisma.ticket.create({
    data: {
      ticketCode,
      customerId: finalCustomerId,
      deviceId,
      title,
      reportedIssue,
      conditionNotes,
      status: "INTAKE",
      warrantyDays,
      termsVersion: intake_terms_version ?? "1",
      notes: {
        create: {
          content: (formData.get("initialNotes") as string)?.trim() || `Ticket created. Issue: ${title}`,
          isInternal: false,
        },
      },
    },
  })

  await logAudit("ticket.create", "ticket", ticket.id, ticketCode)

  // Copy the selected checklist template's items onto the ticket at intake
  // time (a snapshot — later template edits don't retroactively change it).
  const checklistTemplateId = (formData.get("checklistTemplateId") as string) || ""
  if (checklistTemplateId) {
    const template = await prisma.checklistTemplate.findUnique({
      where: { id: checklistTemplateId },
      include: { items: true },
    })
    if (template) {
      const items = buildTicketChecklistItems(template.items)
      if (items.length > 0) {
        await prisma.ticketChecklistItem.createMany({
          data: items.map((i) => ({ ticketId: ticket.id, label: i.label, sortOrder: i.sortOrder, checked: i.checked, note: i.note })),
        })
      }
    }
  }

  // Warranty-return check: prior closed ticket for this customer still under warranty
  const priorWarranty = await prisma.ticket.findFirst({
    where: {
      customerId: finalCustomerId,
      id: { not: ticket.id },
      status: "CLOSED",
      warrantyExpiresAt: { gte: new Date() },
    },
    orderBy: { warrantyExpiresAt: "desc" },
  })
  if (priorWarranty) {
    const until = priorWarranty.warrantyExpiresAt!.toLocaleDateString("en-US")
    await prisma.ticketNote.create({
      data: {
        ticketId: ticket.id,
        content: `⚠ Possible warranty return — prior ticket ${priorWarranty.ticketCode} is under warranty until ${until}.`,
        isInternal: true,
      },
    })
  }

  revalidatePath("/tickets")
  revalidatePath("/")
  redirect(`/tickets/${ticket.id}`)
}

export async function markAuthSignedAction(ticketId: string, signed: boolean) {
  await requireUser()
  const { intake_terms_version } = await getSettings(["intake_terms_version"])
  await prisma.ticket.update({
    where: { id: ticketId },
    data: {
      authSignedAt: signed ? new Date() : null,
      ...(signed ? { termsVersion: intake_terms_version ?? "1" } : {}),
    },
  })
  await logAudit("ticket.auth_signed", "ticket", ticketId, signed ? "Authorization signed (paper)" : "Authorization unmarked")
  revalidatePath(`/tickets/${ticketId}`)
  return { success: true }
}

export async function updateWarrantyDaysAction(ticketId: string, days: number) {
  await requireUser()
  const d = Math.max(0, Math.floor(days) || 0)
  const ticket = await prisma.ticket.findUnique({ where: { id: ticketId }, select: { status: true } })
  if (!ticket) return { error: "Ticket not found" }
  // If already closed, recompute expiry from closedAt-equivalent (now) baseline
  const data: { warrantyDays: number; warrantyExpiresAt?: Date | null } = { warrantyDays: d }
  if (ticket.status === "CLOSED") {
    data.warrantyExpiresAt = computeWarrantyExpiry(d)
  }
  await prisma.ticket.update({ where: { id: ticketId }, data })
  revalidatePath(`/tickets/${ticketId}`)
  return { success: true }
}

export async function advanceTicketStatusAction(
  ticketId: string,
  newStatus: TicketStatus
) {
  await requireUser()
  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    include: { customer: true, device: true, parts: { include: { part: { select: { taxable: true } } } } },
  })
  if (!ticket) return { error: "Ticket not found" }

  // A quote with neither lines nor a typed-in amount can't be sent (the
  // customer would approve "nothing"). The price isn't frozen here: a quote
  // built from lines keeps following them, so a part added mid-repair raises
  // the bill and a removed one doesn't linger as phantom labor. Only an amount
  // the tech typed in is fixed. (0.5.2 saved the line total at this point.)
  let quoteTotal: string | null = null
  if (newStatus === "QUOTE_SENT") {
    const taxRate = parseFloat((await getSettings(["tax_rate_default"])).tax_rate_default ?? "0") || 0
    const q = quoteBreakdown(
      ticket.parts.map((tp) => ({ qty: tp.quantity, unitPrice: tp.unitPriceAtSale, taxable: tp.part.taxable })),
      ticket.quoteAmount,
      taxRate,
    )
    if (q.quote == null || q.subtotal <= 0) {
      return { error: "Add parts & services or set a quote before sending it to the customer." }
    }
    quoteTotal = formatCurrency(q.total)
  }

  // On close, stamp the warranty expiry from the ticket's warranty period.
  let warrantyExpiresAt: Date | null | undefined = undefined
  if (newStatus === "CLOSED" && ticket.warrantyDays > 0) {
    warrantyExpiresAt = computeWarrantyExpiry(ticket.warrantyDays)
  }

  const updatedTicket = await prisma.ticket.update({
    where: { id: ticketId },
    data: {
      status: newStatus,
      closedAt: newStatus === "CLOSED" || newStatus === "CANCELLED" ? new Date() : null,
      ...(warrantyExpiresAt !== undefined ? { warrantyExpiresAt } : {}),
    },
  })

  // The repair is starting: take stock for every line that hasn't had it taken.
  if (commitsStock(ticket.status, newStatus)) {
    const pending = await prisma.ticketPart.findMany({
      where: { ticketId, stockCommitted: false },
      include: { part: { select: { kind: true } } },
    })
    if (pending.length > 0) {
      await prisma.$transaction([
        ...pending
          .filter((tp) => tracksStock(tp.part.kind))
          .map((tp) => prisma.part.update({ where: { id: tp.partId }, data: { quantityOnHand: { decrement: tp.quantity } } })),
        prisma.ticketPart.updateMany({ where: { id: { in: pending.map((tp) => tp.id) } }, data: { stockCommitted: true } }),
      ])
      revalidatePath("/inventory")
    }
  }

  await logAudit("ticket.status", "ticket", ticketId, `${ticket.status} → ${newStatus}`)

  // Automatic progress note. These are customer-visible, so the status page's
  // "Updates from our team" moves along with the repair (they used to be
  // internal, and customers only ever saw "Ticket created"). A cancellation
  // stays staff-only; the status page already says it was cancelled.
  const autoNotes: Partial<Record<TicketStatus, { content: string; isInternal: boolean }>> = {
    DIAGNOSE: { content: "We've started diagnosing your device.", isInternal: false },
    QUOTE_SENT: { content: "Your quote is ready to review.", isInternal: false },
    APPROVED: { content: "Quote approved. Your repair is in the queue.", isInternal: false },
    IN_REPAIR: { content: "Your repair is in progress.", isInternal: false },
    READY: { content: "Your device is ready for pickup.", isInternal: false },
    CLOSED: { content: "Picked up. Thanks for choosing us!", isInternal: false },
    CANCELLED: { content: "Ticket cancelled.", isInternal: true },
  }
  const autoNote = autoNotes[newStatus]
  if (autoNote) {
    await prisma.ticketNote.create({ data: { ticketId, ...autoNote } })
  }

  // SMS + email notification
  const settings = await getSettings(["business_phone", "business_name"])
  const deviceLabel = ticket.device
    ? `${ticket.device.brand ?? ""} ${ticket.device.model ?? ""}`.trim() || ticket.device.type
    : "device"

  if (ticket.customer.smsOptIn && ticket.customer.phone) {
    const smsBody = buildStatusSms(
      newStatus,
      deviceLabel,
      ticket.ticketCode,
      settings.business_phone ?? "",
      publicUrl(),
      quoteTotal
    )
    if (smsBody) {
      await sendSmsComm(ticket.customer.phone, smsBody, {
        customerId: ticket.customerId, ticketId,
      })
    }
  }

  if (ticket.customer.email) {
    const EMAIL_STATUSES = ["DIAGNOSE", "QUOTE_SENT", "READY"]
    if (EMAIL_STATUSES.includes(newStatus)) {
      const { buildStatusEmail } = await import("@/lib/email")
      const msgJson = buildStatusEmail(
        newStatus,
        deviceLabel,
        ticket.ticketCode,
        settings.business_name ?? "Moonlight",
        settings.business_phone ?? "",
        publicUrl(),
        quoteTotal,
        ticket.customer.firstName || ticket.customer.name
      )
      if (msgJson) {
        const msg = JSON.parse(msgJson) as { subject: string; body: string }
        await sendEmailComm(ticket.customer.email, msg.subject, msg.body, {
          customerId: ticket.customerId, ticketId,
        })
      }
    }
  }

  // Automated Google review request on close (guarded against double-send on reopen/re-close).
  if (newStatus === "CLOSED") {
    const { review_request_enabled, review_link_url } = await getSettings(["review_request_enabled", "review_link_url"])
    const shouldSend = shouldSendReviewRequest({
      enabled: review_request_enabled === "true",
      reviewLinkUrl: review_link_url,
      newStatus,
      reviewRequestSentAt: ticket.reviewRequestSentAt,
    })
    if (shouldSend) {
      const businessName = settings.business_name ?? "Moonlight"
      let sentAny = false
      if (ticket.customer.smsOptIn && ticket.customer.phone) {
        const sms = buildReviewRequestSms(businessName, review_link_url!)
        const ok = await sendSmsComm(ticket.customer.phone, sms, { customerId: ticket.customerId, ticketId })
        sentAny = sentAny || ok
      }
      if (ticket.customer.email) {
        const { subject, body } = buildReviewRequestEmail(businessName, review_link_url!, ticket.customer.firstName || ticket.customer.name)
        const ok = await sendEmailComm(ticket.customer.email, subject, body, { customerId: ticket.customerId, ticketId })
        sentAny = sentAny || ok
      }
      if (sentAny) {
        await prisma.ticket.update({ where: { id: ticketId }, data: { reviewRequestSentAt: new Date() } })
      }
    }
  }

  revalidatePath(`/tickets/${ticketId}`)
  revalidatePath("/tickets")
  revalidatePath("/")
  return { success: true, status: updatedTicket.status }
}

export async function updateEstimatedCompletionAction(ticketId: string, date: string | null) {
  await requireUser()
  await prisma.ticket.update({
    where: { id: ticketId },
    data: { estimatedCompletionDate: date ? new Date(date) : null },
  })
  revalidatePath(`/tickets/${ticketId}`)
  return { success: true }
}

export async function startTimerAction(ticketId: string) {
  await requireUser()
  const ticket = await prisma.ticket.findUnique({ where: { id: ticketId }, select: { timerStartedAt: true } })
  if (!ticket) return { error: "Ticket not found" }
  if (ticket.timerStartedAt) return { error: "Timer already running" }
  await prisma.ticket.update({ where: { id: ticketId }, data: { timerStartedAt: new Date() } })
  revalidatePath(`/tickets/${ticketId}`)
  return { success: true }
}

export async function stopTimerAction(ticketId: string) {
  await requireUser()
  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: { timerStartedAt: true, laborMinutes: true },
  })
  if (!ticket?.timerStartedAt) return { error: "Timer not running" }
  const elapsed = Math.round((Date.now() - new Date(ticket.timerStartedAt).getTime()) / 60000)
  await prisma.ticket.update({
    where: { id: ticketId },
    data: { laborMinutes: ticket.laborMinutes + elapsed, timerStartedAt: null },
  })
  revalidatePath(`/tickets/${ticketId}`)
  return { success: true, elapsed }
}

export async function setLaborMinutesAction(ticketId: string, minutes: number) {
  await requireUser()
  await prisma.ticket.update({ where: { id: ticketId }, data: { laborMinutes: Math.max(0, minutes) } })
  revalidatePath(`/tickets/${ticketId}`)
  return { success: true }
}

export async function addTicketNoteAction(
  ticketId: string,
  formData: FormData
) {
  await requireUser()
  const content = (formData.get("content") as string)?.trim()
  if (!content) return { error: "Note content required" }

  const note = await prisma.ticketNote.create({
    data: {
      ticketId,
      content,
      isInternal: formData.get("isInternal") !== "false",
    },
  })

  revalidatePath(`/tickets/${ticketId}`)
  return {
    success: true,
    note: { id: note.id, content: note.content, isInternal: note.isInternal, createdAt: note.createdAt },
  }
}

const UPDATABLE_TICKET_FIELDS = ["diagnosis", "resolution", "quoteAmount"] as const
type UpdatableTicketField = (typeof UPDATABLE_TICKET_FIELDS)[number]

export async function updateTicketFieldAction(
  ticketId: string,
  field: UpdatableTicketField,
  value: string
) {
  await requireUser()
  if (!(UPDATABLE_TICKET_FIELDS as readonly string[]).includes(field)) {
    return { error: "Invalid field" }
  }
  await prisma.ticket.update({
    where: { id: ticketId },
    data: { [field]: field === "quoteAmount" ? parseFloat(value) || null : value || null },
  })
  revalidatePath(`/tickets/${ticketId}`)
  return { success: true }
}

export async function assignTechnicianAction(ticketId: string, technicianId: string | null) {
  await requireUser()
  await prisma.ticket.update({
    where: { id: ticketId },
    data: { assignedToId: technicianId || null },
  })
  revalidatePath(`/tickets/${ticketId}`)
  revalidatePath("/tickets")
  return { success: true }
}
