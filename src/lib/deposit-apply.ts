import { prisma } from "@/lib/prisma"
import { computePaymentResult, roundCents } from "@/lib/money"
import { planDepositApplication } from "@/lib/deposits"

/**
 * Apply a ticket's open deposits to its invoice, oldest first. Each applied
 * amount becomes a Payment (same method as the deposit, note "Deposit") so the
 * invoice, receipt and reports treat it like any other payment. Runs in one
 * transaction so a deposit can never be applied twice.
 *
 * Returns how much was applied and how much of the deposits is left over.
 */
export async function applyOpenDeposits(invoiceId: string): Promise<{ applied: number; leftover: number }> {
  return prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findUnique({ where: { id: invoiceId } })
    if (!invoice || invoice.status === "VOID") return { applied: 0, leftover: 0 }

    const deposits = await tx.deposit.findMany({
      where: { ticketId: invoice.ticketId },
      orderBy: { createdAt: "asc" },
    })
    const plan = planDepositApplication(invoice.total, invoice.amountPaid, deposits)
    if (plan.applications.length === 0) return { applied: 0, leftover: plan.leftover }

    const now = new Date()
    let paid = invoice.amountPaid
    let status = invoice.status
    let paidAt = invoice.paidAt
    let lastMethod = invoice.paymentMethod
    for (const a of plan.applications) {
      const d = deposits.find((x) => x.id === a.depositId)!
      await tx.payment.create({
        data: { invoiceId, amount: a.amount, method: d.method, depositId: d.id, note: `Deposit${d.note ? ` — ${d.note}` : ""}` },
      })
      await tx.deposit.update({
        where: { id: d.id },
        data: { appliedAmount: roundCents(d.appliedAmount + a.amount), invoiceId, appliedAt: now },
      })
      const r = computePaymentResult(invoice.total, paid, a.amount)
      paid = r.amountPaid
      status = r.status
      lastMethod = d.method
      if (r.fullyPaid && !paidAt) paidAt = now
    }
    await tx.invoice.update({
      where: { id: invoiceId },
      data: { amountPaid: paid, status, paidAt, paymentMethod: lastMethod },
    })
    return { applied: plan.totalApplied, leftover: plan.leftover }
  })
}
