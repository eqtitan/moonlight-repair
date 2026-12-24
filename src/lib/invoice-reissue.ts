// Reissuing a voided invoice: what to keep of the voided version, and the
// reissued invoice's paid state. Pure so it can be unit-tested; used by
// invoices/actions.ts and the invoice page.
import { roundCents } from "@/lib/money"

export type RevisionPayment = { amount: number; method: string; note: string | null; createdAt: Date | string }

export type RevisionSnapshot = {
  lineItems: { description: string; qty: number; unitPrice: number; taxable?: boolean }[]
  laborCost: number
  subtotal: number
  taxRate: number
  taxAmount: number
  total: number
  amountPaid: number
  status: string
  notes: string | null
  createdAt: string
  payments: { amount: number; method: string; note: string | null; createdAt: string }[]
}

type InvoiceLike = {
  lineItems: string
  laborCost: number
  subtotal: number
  taxRate: number
  taxAmount: number
  total: number
  amountPaid: number
  status: string
  notes: string | null
  createdAt: Date | string
}

const iso = (d: Date | string) => (d instanceof Date ? d.toISOString() : d)

/** The voided invoice as it was, as stored in InvoiceRevision.snapshot. */
export function buildRevisionSnapshot(invoice: InvoiceLike, payments: RevisionPayment[]): string {
  let lineItems: RevisionSnapshot["lineItems"] = []
  try { lineItems = JSON.parse(invoice.lineItems) } catch { /* keep empty */ }
  const snap: RevisionSnapshot = {
    lineItems,
    laborCost: invoice.laborCost,
    subtotal: invoice.subtotal,
    taxRate: invoice.taxRate,
    taxAmount: invoice.taxAmount,
    total: invoice.total,
    amountPaid: invoice.amountPaid,
    status: invoice.status,
    notes: invoice.notes,
    createdAt: iso(invoice.createdAt),
    payments: payments.map((p) => ({ amount: p.amount, method: p.method, note: p.note, createdAt: iso(p.createdAt) })),
  }
  return JSON.stringify(snap)
}

export function parseRevisionSnapshot(json: string): RevisionSnapshot | null {
  try {
    const s = JSON.parse(json)
    return s && typeof s === "object" && Array.isArray(s.lineItems) ? (s as RevisionSnapshot) : null
  } catch {
    return null
  }
}

/**
 * Paid state of the reissued invoice, from the payments still on it (cash and
 * card payments stay through a void; deposits were returned and are applied
 * again afterwards). More than the new total is capped and reported as overpaid.
 */
export function reissuedPaidState(newTotal: number, keptPayments: number, previousPaidAt: Date | null, now: Date) {
  const kept = roundCents(keptPayments)
  const total = roundCents(newTotal)
  if (kept <= 0) return { amountPaid: 0, status: "DRAFT" as const, paidAt: null, overpaid: 0 }
  if (kept >= total) {
    return { amountPaid: total, status: "PAID" as const, paidAt: previousPaidAt ?? now, overpaid: roundCents(kept - total) }
  }
  return { amountPaid: kept, status: "PARTIAL" as const, paidAt: null, overpaid: 0 }
}
