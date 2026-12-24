"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { requireRole, requireUser } from "@/lib/auth"
import { logAudit } from "@/lib/audit"
import { DEPOSIT_METHODS, depositRemaining, parseDepositAmount, type DepositMethod } from "@/lib/deposits"
import { applyOpenDeposits } from "@/lib/deposit-apply"
import { roundCents } from "@/lib/money"

export async function addDepositAction(ticketId: string, amount: string, method: string, note: string) {
  const user = await requireUser()
  const amt = parseDepositAmount(amount)
  if (amt == null) return { error: "Enter an amount greater than zero" }
  if (!DEPOSIT_METHODS.includes(method as DepositMethod)) return { error: "Choose cash, check or other" }

  const ticket = await prisma.ticket.findUnique({ where: { id: ticketId }, include: { invoice: true } })
  if (!ticket) return { error: "Ticket not found" }
  if (ticket.status === "CLOSED" || ticket.status === "CANCELLED") return { error: "This ticket is closed" }
  if (ticket.invoice) return { error: "This ticket already has an invoice. Record the money as a payment on the invoice." }

  const deposit = await prisma.deposit.create({
    data: { ticketId, amount: amt, method, note: note.trim().slice(0, 200) || null, takenBy: user.name },
  })
  await logAudit("deposit.taken", "ticket", ticketId, `${method} ${amt.toFixed(2)}`)
  revalidatePath(`/tickets/${ticketId}`)
  return { success: true, depositId: deposit.id }
}

/** Record that what's left of a deposit was handed back. No money moves through Moonlight. */
export async function refundDepositAction(depositId: string) {
  await requireRole("MANAGER")
  const d = await prisma.deposit.findUnique({ where: { id: depositId } })
  if (!d) return { error: "Deposit not found" }
  const remaining = depositRemaining(d)
  if (remaining <= 0) return { error: "Nothing left on this deposit to refund" }

  await prisma.deposit.update({
    where: { id: depositId },
    data: { refundedAmount: roundCents(d.refundedAmount + remaining), refundedAt: new Date() },
  })
  await logAudit("deposit.refunded", "ticket", d.ticketId, `${d.method} ${remaining.toFixed(2)} refunded`)
  revalidatePath(`/tickets/${d.ticketId}`)
  return { success: true, refunded: remaining }
}

/** Apply open deposits to the ticket's invoice, e.g. after the invoice total went up. */
export async function applyDepositsAction(ticketId: string) {
  await requireUser()
  const invoice = await prisma.invoice.findUnique({ where: { ticketId } })
  if (!invoice) return { error: "Create the invoice first" }
  if (invoice.status === "VOID") return { error: "The invoice is void" }
  const r = await applyOpenDeposits(invoice.id)
  if (r.applied > 0) await logAudit("deposit.applied", "invoice", invoice.id, `${r.applied.toFixed(2)} from deposits`)
  revalidatePath(`/tickets/${ticketId}`)
  revalidatePath(`/invoices/${invoice.id}`)
  return { success: true, applied: r.applied, leftover: r.leftover }
}
