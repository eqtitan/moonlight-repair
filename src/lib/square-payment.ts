import { prisma } from "@/lib/prisma"
import { computePaymentResult, roundCents } from "@/lib/money"
import { squarePaymentNote, type SquarePaymentEvent } from "@/lib/square-webhook"

export type SquareRecordOutcome =
  | "recorded"
  | "already-recorded"
  | "no-matching-invoice"
  | "invoice-void"

/**
 * Record a completed Square payment against the invoice whose payment link it
 * came from (matched by Square order id, including links since replaced), as a Payment like any other, so the
 * invoice, receipt and cash report all include it. Idempotent on Square's
 * payment id: retries and the created/updated pair record it once.
 */
export async function recordSquarePayment(ev: SquarePaymentEvent): Promise<{ outcome: SquareRecordOutcome; invoiceId?: string; overpaid?: number }> {
  try {
    return await prisma.$transaction(async (tx) => {
      if (await tx.payment.findUnique({ where: { squarePaymentId: ev.paymentId }, select: { id: true } })) {
        return { outcome: "already-recorded" as const }
      }
      const invoice = await tx.invoice.findFirst({ where: { OR: [{ squareOrderId: ev.orderId }, { squareLinks: { some: { orderId: ev.orderId } } }] } })
      if (!invoice) return { outcome: "no-matching-invoice" as const }
      // Money arrived for an invoice that was voided after its link was sent.
      // Don't put it on a void invoice; the caller logs it for a person to sort out.
      if (invoice.status === "VOID") return { outcome: "invoice-void" as const, invoiceId: invoice.id }

      const amount = roundCents(ev.amount)
      // More than was owed (e.g. paid in cash, then the link too). The money
      // did come in, so it is recorded; the caller flags it for a refund.
      const overpaid = Math.max(0, roundCents(amount - Math.max(0, roundCents(invoice.total - invoice.amountPaid))))
      const r = computePaymentResult(invoice.total, invoice.amountPaid, amount)
      await tx.payment.create({
        data: { invoiceId: invoice.id, amount, method: "SQUARE", note: squarePaymentNote(ev), squarePaymentId: ev.paymentId },
      })
      await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          amountPaid: r.amountPaid,
          status: r.status,
          paymentMethod: "SQUARE",
          paidAt: r.fullyPaid ? (invoice.paidAt ?? new Date()) : invoice.paidAt,
        },
      })
      return { outcome: "recorded" as const, invoiceId: invoice.id, overpaid }
    })
  } catch (e) {
    // Two deliveries racing: the unique index on squarePaymentId stopped the second.
    if ((e as { code?: string }).code === "P2002") return { outcome: "already-recorded" }
    throw e
  }
}
