// Pure rules for Square's payment webhooks, kept free of Prisma for tests.
//
// Square's Payments API sends `payment.created` and `payment.updated` (there
// is no `payment.completed`). The Payment is at data.object.payment, and a
// payment is done when its status is COMPLETED. amount_money excludes the
// tip; total_money = amount_money + tip_money. Money is in cents.
// https://developer.squareup.com/reference/square/payments-api/webhooks/payment.updated

export type SquarePaymentEvent = {
  eventId: string | null
  paymentId: string
  orderId: string
  status: string
  /** Dollars, without the tip: what goes against the invoice. */
  amount: number
  /** Dollars of tip, if any (not counted against the invoice). */
  tip: number
}

const PAYMENT_EVENTS = new Set(["payment.created", "payment.updated"])

function cents(m: unknown): number | null {
  if (!m || typeof m !== "object") return null
  const { amount, currency } = m as { amount?: unknown; currency?: unknown }
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 0) return null
  if (currency !== undefined && currency !== "USD") return null
  return amount
}

/** Read a webhook body. Returns null for anything that isn't a usable USD payment event. */
export function parseSquarePaymentEvent(body: unknown): SquarePaymentEvent | null {
  if (!body || typeof body !== "object") return null
  const b = body as { type?: unknown; event_id?: unknown; data?: { object?: { payment?: unknown } } }
  if (typeof b.type !== "string" || !PAYMENT_EVENTS.has(b.type)) return null
  const p = b.data?.object?.payment as Record<string, unknown> | undefined
  if (!p || typeof p !== "object") return null
  if (typeof p.id !== "string" || !p.id) return null
  if (typeof p.order_id !== "string" || !p.order_id) return null
  if (typeof p.status !== "string") return null
  const amount = cents(p.amount_money)
  if (amount == null) return null
  const tip = p.tip_money === undefined ? 0 : cents(p.tip_money)
  if (tip == null) return null
  return {
    eventId: typeof b.event_id === "string" ? b.event_id : null,
    paymentId: p.id,
    orderId: p.order_id,
    status: p.status,
    amount: amount / 100,
    tip: tip / 100,
  }
}

/** Only a completed, non-zero payment is money in. APPROVED/PENDING may still be cancelled. */
export function shouldRecordSquarePayment(ev: SquarePaymentEvent): boolean {
  return ev.status === "COMPLETED" && ev.amount > 0
}

export function squarePaymentNote(ev: SquarePaymentEvent): string {
  return ev.tip > 0 ? `Square card payment (plus $${ev.tip.toFixed(2)} tip)` : "Square card payment"
}
