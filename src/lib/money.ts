import type { InvoiceStatus } from "@/generated/prisma/enums"

/** Round to cents to avoid floating-point drift. */
export function roundCents(n: number): number {
  return Math.round(n * 100) / 100
}

export type InvoiceLine = { qty: number; unitPrice: number; taxable?: boolean }

/**
 * Compute invoice subtotal/tax/total. Labor is always taxed; line items are
 * taxed unless explicitly taxable === false.
 */
export function computeInvoiceTotals(lines: InvoiceLine[], laborCost: number, taxRatePct: number) {
  const subtotal = roundCents(lines.reduce((s, l) => s + l.qty * l.unitPrice, 0) + laborCost)
  const taxableBase = lines.reduce((s, l) => s + (l.taxable !== false ? l.qty * l.unitPrice : 0), 0) + laborCost
  const taxAmount = roundCents(taxableBase * (taxRatePct / 100))
  const total = roundCents(subtotal + taxAmount)
  return { subtotal, taxAmount, total }
}

export type PaymentResult = {
  amountPaid: number
  balance: number
  status: Extract<InvoiceStatus, "PARTIAL" | "PAID">
  fullyPaid: boolean
}

/**
 * Compute the resulting paid amount, balance, and invoice status after
 * applying a payment. amountPaid is capped at total (overpayment is clamped).
 */
export function computePaymentResult(
  total: number,
  currentPaid: number,
  paymentAmount: number
): PaymentResult {
  const newPaid = roundCents(currentPaid + paymentAmount)
  const fullyPaid = newPaid >= total
  const amountPaid = fullyPaid ? roundCents(total) : newPaid
  return {
    amountPaid,
    balance: roundCents(total - amountPaid),
    status: fullyPaid ? "PAID" : "PARTIAL",
    fullyPaid,
  }
}
