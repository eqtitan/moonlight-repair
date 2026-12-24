import { roundCents } from "@/lib/money"

export const DEPOSIT_METHODS = ["CASH", "CHECK", "OTHER"] as const
export type DepositMethod = (typeof DEPOSIT_METHODS)[number]

export type DepositAmounts = {
  id: string
  amount: number
  appliedAmount: number
  refundedAmount: number
}

/** What's left of a deposit: not yet applied to an invoice and not refunded. */
export function depositRemaining(d: Omit<DepositAmounts, "id">): number {
  return Math.max(0, roundCents(d.amount - d.appliedAmount - d.refundedAmount))
}

export type DepositApplication = { depositId: string; amount: number }

/**
 * Work out how much of each open deposit goes onto an invoice, oldest first,
 * without paying more than the invoice's balance. Whatever is left over stays
 * on the deposit (shown as "refund due" once the invoice is fully paid).
 */
export function planDepositApplication(
  invoiceTotal: number,
  invoiceAmountPaid: number,
  deposits: DepositAmounts[],
): { applications: DepositApplication[]; totalApplied: number; leftover: number } {
  let balance = Math.max(0, roundCents(invoiceTotal - invoiceAmountPaid))
  const applications: DepositApplication[] = []
  let leftover = 0
  for (const d of deposits) {
    const remaining = depositRemaining(d)
    if (remaining <= 0) continue
    const amount = roundCents(Math.min(remaining, balance))
    if (amount > 0) {
      applications.push({ depositId: d.id, amount })
      balance = roundCents(balance - amount)
    }
    leftover = roundCents(leftover + remaining - amount)
  }
  const totalApplied = roundCents(applications.reduce((s, a) => s + a.amount, 0))
  return { applications, totalApplied, leftover }
}

/** Parse a deposit amount typed by staff. Returns null if it isn't a positive amount. */
export function parseDepositAmount(raw: unknown): number | null {
  const n = typeof raw === "number" ? raw : Number(String(raw ?? "").replace(/[$,\s]/g, ""))
  if (!Number.isFinite(n)) return null
  const amt = roundCents(n)
  return amt > 0 && amt < 100000 ? amt : null
}

export type DepositPayment = { id: string; amount: number; depositId: string | null }
export type VoidReturnPlan = {
  /** Deposit payments to remove from the voided invoice. */
  deletePaymentIds: string[]
  /** New appliedAmount per deposit; `unlink` when nothing of it stays applied. */
  depositUpdates: { id: string; appliedAmount: number; unlink: boolean }[]
  /** Total handed back to the deposits. */
  returned: number
}

/**
 * When an invoice is voided, the deposit money applied to it goes back to its
 * deposits, so the ticket shows it as open again (refund due). Other payments
 * (cash, card) stay on the voided invoice: that money really was received.
 */
export function planVoidDepositReturn(
  payments: DepositPayment[],
  deposits: { id: string; appliedAmount: number }[],
): VoidReturnPlan {
  const back = new Map<string, number>()
  const deletePaymentIds: string[] = []
  for (const p of payments) {
    if (!p.depositId) continue
    deletePaymentIds.push(p.id)
    back.set(p.depositId, roundCents((back.get(p.depositId) ?? 0) + p.amount))
  }
  const depositUpdates = deposits
    .filter((d) => back.has(d.id))
    .map((d) => {
      const appliedAmount = Math.max(0, roundCents(d.appliedAmount - back.get(d.id)!))
      return { id: d.id, appliedAmount, unlink: appliedAmount === 0 }
    })
  const returned = roundCents([...back.values()].reduce((s, v) => s + v, 0))
  return { deletePaymentIds, depositUpdates, returned }
}
