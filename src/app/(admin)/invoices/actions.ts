"use server"

import { planVoidDepositReturn } from "@/lib/deposits"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { createSquarePaymentLink, deleteSquarePaymentLink, squareLinkKey } from "@/lib/square"
import { getSettings } from "@/lib/settings"
import { logAudit } from "@/lib/audit"
import { logError } from "@/lib/error-log"
import { computePaymentResult, computeInvoiceTotals, roundCents } from "@/lib/money"
import { requireUser, requireRole } from "@/lib/auth"
import { applyOpenDeposits } from "@/lib/deposit-apply"
import { buildRevisionSnapshot, reissuedPaidState } from "@/lib/invoice-reissue"
import { hasRole } from "@/lib/roles"

type LineItem = { description: string; qty: number; unitPrice: number; taxable?: boolean }

export async function createInvoiceAction(formData: FormData) {
  const user = await requireUser()
  const ticketId = formData.get("ticketId") as string
  if (!ticketId) return { error: "Ticket ID required" }

  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    include: { parts: { include: { part: true } }, invoice: true },
  })
  if (!ticket) return { error: "Ticket not found" }
  // One invoice per ticket. A voided one is reissued in place (below), so
  // the ticket can be billed again; any other existing invoice just opens.
  const reissuing = ticket.invoice?.status === "VOID"
  if (ticket.invoice && !reissuing) redirect(`/invoices/${ticket.invoice.id}`)
  if (reissuing && !hasRole(user.role, "MANAGER")) return { error: "Only a manager or the owner can reissue a voided invoice" }

  const laborCost = parseFloat(formData.get("laborCost") as string) || 0
  const taxRate = parseFloat(formData.get("taxRate") as string) || 0
  const notes = (formData.get("notes") as string)?.trim() || null

  // Build line items from ticket parts (carry each item's taxable flag)
  const lineItems: LineItem[] = ticket.parts.map((tp) => ({
    description: tp.part.name,
    qty: tp.quantity,
    unitPrice: tp.unitPriceAtSale,
    taxable: tp.part.taxable,
  }))

  // Add any extra line items from form (manual lines are taxable by default)
  const extraCount = parseInt(formData.get("extraLineCount") as string) || 0
  for (let i = 0; i < extraCount; i++) {
    const desc = (formData.get(`extra_desc_${i}`) as string)?.trim()
    const qty = parseFloat(formData.get(`extra_qty_${i}`) as string) || 1
    const price = parseFloat(formData.get(`extra_price_${i}`) as string) || 0
    if (desc) lineItems.push({ description: desc, qty, unitPrice: price, taxable: true })
  }

  const { subtotal, taxAmount, total } = computeInvoiceTotals(lineItems, laborCost, taxRate)

  const invoice = reissuing
    ? await reissueVoidedInvoice(ticket.invoice!.id, user.name, { lineItems, laborCost, subtotal, taxRate, taxAmount, total, notes })
    : await prisma.invoice.create({
        data: {
          ticketId,
          lineItems: JSON.stringify(lineItems),
          laborCost,
          subtotal,
          taxRate,
          taxAmount,
          total,
          notes,
        },
      })
  if ("error" in invoice) return { error: invoice.error }

  // Money taken up front on the ticket counts toward the new invoice.
  const deposits = await applyOpenDeposits(invoice.id)
  if (deposits.applied > 0) {
    await logAudit("deposit.applied", "invoice", invoice.id, `${deposits.applied.toFixed(2)} from deposits`)
  }

  revalidatePath(`/tickets/${ticketId}`)
  revalidatePath("/invoices")
  redirect(`/invoices/${invoice.id}`)
}

/**
 * Rebuild a voided invoice from new lines, keeping the voided version in
 * InvoiceRevision first. Cash and card payments that stayed on it through the
 * void count toward the new total; deposits (returned at the void) are applied
 * again by the caller.
 */
async function reissueVoidedInvoice(
  invoiceId: string,
  userName: string,
  next: { lineItems: LineItem[]; laborCost: number; subtotal: number; taxRate: number; taxAmount: number; total: number; notes: string | null },
): Promise<{ id: string; overpaid: number } | { error: string }> {
  const voidAudit = await prisma.auditLog.findFirst({
    where: { action: "invoice.voided", entityType: "invoice", entityId: invoiceId },
    orderBy: { createdAt: "desc" },
  })
  const result = await prisma.$transaction(async (tx) => {
    const old = await tx.invoice.findUnique({ where: { id: invoiceId }, include: { payments: { orderBy: { createdAt: "asc" } } } })
    // Re-checked inside the transaction: two clicks can't reissue twice.
    if (!old || old.status !== "VOID") return { error: "This invoice is no longer void; reload the page" }
    const revision = (await tx.invoiceRevision.count({ where: { invoiceId } })) + 1
    await tx.invoiceRevision.create({
      data: {
        invoiceId,
        revision,
        snapshot: buildRevisionSnapshot(old, old.payments),
        voidedAt: voidAudit?.createdAt ?? null,
        voidedBy: voidAudit?.userName ?? null,
        reissuedBy: userName,
      },
    })
    const kept = old.payments.reduce((s, p) => s + p.amount, 0)
    const paid = reissuedPaidState(next.total, kept, old.paidAt, new Date())
    await tx.invoice.update({
      where: { id: invoiceId },
      data: {
        lineItems: JSON.stringify(next.lineItems),
        laborCost: next.laborCost,
        subtotal: next.subtotal,
        taxRate: next.taxRate,
        taxAmount: next.taxAmount,
        total: next.total,
        notes: next.notes,
        amountPaid: paid.amountPaid,
        status: paid.status,
        paidAt: paid.paidAt,
        // The old payment link was for the old amount.
        squareLink: null,
      },
    })
    return { id: invoiceId, overpaid: paid.overpaid, revision, total: next.total }
  })
  if ("error" in result) return result
  await logAudit("invoice.reissued", "invoice", invoiceId, `revision ${result.revision} kept; new total ${result.total.toFixed(2)}`)
  if (result.overpaid > 0) {
    await logAudit("invoice.overpaid", "invoice", invoiceId, `payments kept through the void exceed the reissued total by ${result.overpaid.toFixed(2)}; refund the difference`)
  }
  return { id: result.id, overpaid: result.overpaid }
}

export async function updateInvoiceAction(invoiceId: string, formData: FormData) {
  await requireUser()
  const laborCost = parseFloat(formData.get("laborCost") as string) || 0
  const taxRate = parseFloat(formData.get("taxRate") as string) || 0
  const notes = (formData.get("notes") as string)?.trim() || null

  const lineItems: LineItem[] = []
  const count = parseInt(formData.get("lineCount") as string) || 0
  for (let i = 0; i < count; i++) {
    const desc = (formData.get(`li_desc_${i}`) as string)?.trim()
    const qty = parseFloat(formData.get(`li_qty_${i}`) as string) || 1
    const price = parseFloat(formData.get(`li_price_${i}`) as string) || 0
    if (desc) lineItems.push({ description: desc, qty, unitPrice: price })
  }

  const subtotal = lineItems.reduce((sum, li) => sum + li.qty * li.unitPrice, 0) + laborCost
  const taxAmount = subtotal * (taxRate / 100)
  const total = subtotal + taxAmount

  const invoice = await prisma.invoice.update({
    where: { id: invoiceId },
    data: { lineItems: JSON.stringify(lineItems), laborCost, subtotal, taxRate, taxAmount, total, notes },
  })

  revalidatePath(`/invoices/${invoiceId}`)
  revalidatePath(`/tickets/${invoice.ticketId}`)
  return { success: true }
}

export async function sendInvoiceAction(invoiceId: string) {
  await requireUser()
  await prisma.invoice.update({ where: { id: invoiceId }, data: { status: "SENT" } })
  revalidatePath(`/invoices/${invoiceId}`)
  return { success: true }
}

export async function markPaidAction(invoiceId: string, paymentMethod: string) {
  await requireUser()
  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } })
  if (!invoice) return { error: "Invoice not found" }

  const balance = roundCents(invoice.total - invoice.amountPaid)
  if (balance > 0) {
    await prisma.payment.create({
      data: { invoiceId, amount: balance, method: paymentMethod, note: "Marked paid in full" },
    })
  }

  await prisma.invoice.update({
    where: { id: invoiceId },
    data: { status: "PAID", paymentMethod, amountPaid: invoice.total, paidAt: new Date() },
  })
  await logAudit("invoice.paid", "invoice", invoiceId, `Paid in full (${paymentMethod})`)
  revalidatePath(`/invoices/${invoiceId}`)
  return { success: true }
}

export async function recordPaymentAction(invoiceId: string, amount: number, method: string, note?: string) {
  await requireUser()
  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } })
  if (!invoice) return { error: "Invoice not found" }
  if (invoice.status === "VOID") return { error: "Cannot record a payment on a voided invoice" }

  const amt = roundCents(Number(amount) || 0)
  if (amt <= 0) return { error: "Enter an amount greater than zero" }

  const result = computePaymentResult(invoice.total, invoice.amountPaid, amt)

  await prisma.payment.create({
    data: { invoiceId, amount: amt, method, note: note?.trim() || null },
  })

  await prisma.invoice.update({
    where: { id: invoiceId },
    data: {
      amountPaid: result.amountPaid,
      status: result.status,
      paymentMethod: method,
      paidAt: result.fullyPaid ? new Date() : invoice.paidAt,
    },
  })

  await logAudit("invoice.payment", "invoice", invoiceId, `${method} ${amt.toFixed(2)}${result.fullyPaid ? " (now paid in full)" : ""}`)
  revalidatePath(`/invoices/${invoiceId}`)
  return { success: true, amountPaid: result.amountPaid, status: result.status, balance: result.balance }
}

/**
 * Void an invoice. Deposit money applied to it goes back to its deposits, so
 * the ticket shows it as open again and it can be refunded; cash or card
 * payments stay on the voided invoice, since that money really came in.
 */
export async function voidInvoiceAction(invoiceId: string) {
  await requireRole("MANAGER")
  const result = await prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findUnique({ where: { id: invoiceId }, include: { payments: true } })
    if (!invoice) return { error: "Invoice not found" as const }
    if (invoice.status === "VOID") return { ticketId: invoice.ticketId, returned: 0 }
    const depositIds = invoice.payments.map((p) => p.depositId).filter((d): d is string => !!d)
    const deposits = depositIds.length ? await tx.deposit.findMany({ where: { id: { in: depositIds } } }) : []
    const plan = planVoidDepositReturn(invoice.payments, deposits)
    if (plan.deletePaymentIds.length) await tx.payment.deleteMany({ where: { id: { in: plan.deletePaymentIds } } })
    for (const u of plan.depositUpdates) {
      await tx.deposit.update({
        where: { id: u.id },
        data: u.unlink ? { appliedAmount: u.appliedAmount, invoiceId: null, appliedAt: null } : { appliedAmount: u.appliedAmount },
      })
    }
    await tx.invoice.update({
      where: { id: invoiceId },
      data: { status: "VOID", amountPaid: Math.max(0, roundCents(invoice.amountPaid - plan.returned)) },
    })
    return { ticketId: invoice.ticketId, returned: plan.returned }
  })
  if ("error" in result) return { error: result.error }
  await logAudit("invoice.voided", "invoice", invoiceId, result.returned > 0 ? `${result.returned.toFixed(2)} of deposits returned to the ticket` : undefined)
  revalidatePath(`/invoices/${invoiceId}`)
  revalidatePath(`/tickets/${result.ticketId}`)
  return { success: true, returned: result.returned }
}

/**
 * A payment link for what's owed now. If the invoice already has a link for a
 * different amount, that one is turned off at Square first, so the customer
 * can't pay the old amount.
 */
export async function generateSquareLinkAction(invoiceId: string) {
  await requireUser()
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: { ticket: true, squareLinks: true },
  })
  if (!invoice) return { error: "Invoice not found" }
  if (invoice.status === "VOID") return { error: "This invoice is void" }

  // Charge what's still owed: deposits and earlier payments are already in.
  const balance = roundCents(invoice.total - invoice.amountPaid)
  if (balance <= 0) return { error: "Nothing left to pay on this invoice" }
  const amountCents = Math.round(balance * 100)

  const open = invoice.squareLinks.filter((l) => !l.closedAt)
  if (invoice.squareLink && open.some((l) => l.orderId === invoice.squareOrderId && l.amountCents === amountCents)) {
    return { success: true, url: invoice.squareLink, amountCents }
  }

  for (const link of open) {
    if (link.squareId) {
      const off = await deleteSquarePaymentLink(link.squareId)
      if (!off.ok) return { error: `The old link couldn't be turned off, so no new one was made. ${off.error}` }
      await closeSquareLink(invoiceId, link.id)
      if (!off.cancelled) {
        revalidatePath(`/invoices/${invoiceId}`)
        return { linkOff: true, error: "The old link is off, but a payment on it may still be going through. Reload in a minute and check the balance before making a new link." }
      }
    } else {
      // Made before Moonlight kept Square's link id, so it can't be turned off from here.
      await logError("Square payment link", new Error(`Invoice ${invoiceId} has an older Square link (order ${link.orderId}) that Moonlight can't turn off. Deactivate it in the Square dashboard.`))
      await closeSquareLink(invoiceId, link.id)
    }
  }

  const description = `Repair invoice — Ticket ${invoice.ticket.ticketCode}`
  const result = await createSquarePaymentLink(squareLinkKey(invoiceId, invoice.squareLinks.length, amountCents), amountCents, description)
  if (!result.ok) {
    revalidatePath(`/invoices/${invoiceId}`)
    return { linkOff: open.length > 0, error: result.error }
  }

  await prisma.$transaction([
    // A double click gets the same link from Square twice; keep one row.
    prisma.squareLink.upsert({
      where: { orderId: result.orderId },
      create: { invoiceId, squareId: result.id, orderId: result.orderId, amountCents },
      update: {},
    }),
    prisma.invoice.update({
      where: { id: invoiceId },
      data: { squareLink: result.url, squareOrderId: result.orderId },
    }),
  ])

  revalidatePath(`/invoices/${invoiceId}`)
  return { success: true, url: result.url, amountCents }
}

async function closeSquareLink(invoiceId: string, linkId: string) {
  await prisma.$transaction([
    prisma.squareLink.update({ where: { id: linkId }, data: { closedAt: new Date() } }),
    prisma.invoice.update({ where: { id: invoiceId }, data: { squareLink: null } }),
  ])
}
