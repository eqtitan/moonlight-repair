import { describe, it, expect } from "vitest"
import { parseSquarePaymentEvent, shouldRecordSquarePayment, squarePaymentNote } from "./square-webhook"
import { planVoidDepositReturn } from "./deposits"

// Shaped like Square's documented payment.updated example.
function event(over: Record<string, unknown> = {}, type = "payment.updated") {
  return {
    merchant_id: "M1", type, event_id: "6a8f5f28-54a1-4eb0-a98a-3111513fd4fc", created_at: "2026-11-07T15:00:00Z",
    data: {
      type: "payment", id: "hYy9pRFVxpDsO1FB05SunFWUe9JZY",
      object: { payment: { id: "hYy9pRFVxpDsO1FB05SunFWUe9JZY", order_id: "ORDER1", status: "COMPLETED",
        amount_money: { amount: 6555, currency: "USD" }, total_money: { amount: 6555, currency: "USD" }, ...over } },
    },
  }
}

describe("Square payment webhooks", () => {
  it("reads a completed payment in dollars", () => {
    expect(parseSquarePaymentEvent(event())).toEqual({
      eventId: "6a8f5f28-54a1-4eb0-a98a-3111513fd4fc", paymentId: "hYy9pRFVxpDsO1FB05SunFWUe9JZY",
      orderId: "ORDER1", status: "COMPLETED", amount: 65.55, tip: 0,
    })
    expect(shouldRecordSquarePayment(parseSquarePaymentEvent(event())!)).toBe(true)
  })
  it("accepts payment.created too, but only records COMPLETED", () => {
    const created = parseSquarePaymentEvent(event({ status: "APPROVED" }, "payment.created"))!
    expect(created.status).toBe("APPROVED")
    expect(shouldRecordSquarePayment(created)).toBe(false)
  })
  it("keeps the tip out of the invoice amount", () => {
    const ev = parseSquarePaymentEvent(event({ tip_money: { amount: 500, currency: "USD" }, total_money: { amount: 7055, currency: "USD" } }))!
    expect(ev.amount).toBe(65.55)
    expect(ev.tip).toBe(5)
    expect(squarePaymentNote(ev)).toBe("Square card payment (plus $5.00 tip)")
  })
  it("ignores the events the old code listened for, and anything malformed", () => {
    expect(parseSquarePaymentEvent(event({}, "payment.completed"))).toBeNull()
    expect(parseSquarePaymentEvent({ type: "order.updated", data: { object: { order_updated: { order_id: "ORDER1", state: "COMPLETED" } } } })).toBeNull()
    expect(parseSquarePaymentEvent(event({ order_id: undefined }))).toBeNull()
    expect(parseSquarePaymentEvent(event({ amount_money: { amount: 65.55, currency: "USD" } }))).toBeNull()
    expect(parseSquarePaymentEvent(event({ amount_money: { amount: 6555, currency: "CAD" } }))).toBeNull()
    expect(parseSquarePaymentEvent(null)).toBeNull()
    expect(shouldRecordSquarePayment(parseSquarePaymentEvent(event({ amount_money: { amount: 0, currency: "USD" } }))!)).toBe(false)
  })
})

describe("voiding an invoice returns its deposits", () => {
  it("removes only deposit payments and reduces what each deposit has applied", () => {
    const plan = planVoidDepositReturn(
      [
        { id: "p1", amount: 50, depositId: "d1" },
        { id: "p2", amount: 20, depositId: null }, // cash: stays on the voided invoice
        { id: "p3", amount: 15.55, depositId: "d2" },
      ],
      [{ id: "d1", appliedAmount: 50 }, { id: "d2", appliedAmount: 30 }, { id: "d3", appliedAmount: 10 }],
    )
    expect(plan.deletePaymentIds).toEqual(["p1", "p3"])
    expect(plan.depositUpdates).toEqual([
      { id: "d1", appliedAmount: 0, unlink: true },
      { id: "d2", appliedAmount: 14.45, unlink: false },
    ])
    expect(plan.returned).toBe(65.55)
  })
  it("does nothing when no deposit was applied", () => {
    expect(planVoidDepositReturn([{ id: "p", amount: 10, depositId: null }], [])).toEqual({ deletePaymentIds: [], depositUpdates: [], returned: 0 })
  })
})
