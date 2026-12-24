"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { sendEmailComm } from "@/lib/notify"
import { escapeHtml } from "@/lib/html"
import { getSettings } from "@/lib/settings"
import { rateLimitByIp } from "@/lib/rate-limit"
import { recordStatusMiss, statusLookupBlocked } from "@/lib/status-lookup"

/**
 * Public quote response from the customer-facing status page.
 * Guarded only by the ticket code (the same secret the customer already holds).
 * Only acts when the ticket is currently awaiting approval.
 */
export async function respondToQuoteAction(ticketCode: string, decision: "approve" | "decline") {
  const rl = await rateLimitByIp("quote-response", 10, 60 * 60 * 1000)
  if (!rl.ok || (await statusLookupBlocked())) return { error: "Too many attempts. Please try again later." }

  const ticket = await prisma.ticket.findUnique({
    where: { ticketCode: ticketCode.toUpperCase() },
    include: { customer: true, device: true },
  })
  if (!ticket) {
    // Same guessing budget as the status page itself.
    await recordStatusMiss()
    return { error: "Ticket not found" }
  }
  if (ticket.status !== "QUOTE_SENT") {
    return { error: "This quote is no longer awaiting a response" }
  }

  const newStatus = decision === "approve" ? "APPROVED" : "CANCELLED"

  await prisma.ticket.update({
    where: { id: ticket.id },
    data: {
      status: newStatus,
      closedAt: newStatus === "CANCELLED" ? new Date() : null,
    },
  })

  await prisma.ticketNote.create({
    data: {
      ticketId: ticket.id,
      content: decision === "approve"
        ? "Customer approved the quote online."
        : "Customer declined the quote online.",
      isInternal: true,
    },
  })

  await prisma.auditLog.create({
    data: {
      userId: "customer",
      userName: ticket.customer.name,
      action: "ticket.quote_response",
      entityType: "ticket",
      entityId: ticket.id,
      detail: decision === "approve" ? "Approved online" : "Declined online",
    },
  })

  // Notify the shop by email if configured
  const settings = await getSettings(["business_email", "business_name"])
  if (settings.business_email) {
    const deviceLabel = ticket.device
      ? [ticket.device.brand, ticket.device.model].filter(Boolean).join(" ") || ticket.device.type
      : "device"
    await sendEmailComm(
      settings.business_email,
      `Quote ${decision === "approve" ? "APPROVED" : "DECLINED"} — ${ticket.ticketCode}`,
      `<p>${escapeHtml(ticket.customer.name)} has <strong>${decision === "approve" ? "approved" : "declined"}</strong> the quote for their ${escapeHtml(deviceLabel)} (${ticket.ticketCode}).</p>`,
      { customerId: ticket.customerId, ticketId: ticket.id }
    )
  }

  revalidatePath(`/status/${ticketCode}`)
  return { success: true, status: newStatus }
}
