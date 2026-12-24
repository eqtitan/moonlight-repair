import { describe, it, expect } from "vitest"
import { roundCents, computePaymentResult, computeInvoiceTotals } from "./money"

describe("roundCents", () => {
  it("rounds to two decimals", () => {
    expect(roundCents(10.005)).toBe(10.01)
    expect(roundCents(10.004)).toBe(10)
    expect(roundCents(0.1 + 0.2)).toBe(0.3) // floating-point drift
  })
})

describe("computePaymentResult", () => {
  it("marks PARTIAL when payment is less than total", () => {
    const r = computePaymentResult(200, 0, 50)
    expect(r.status).toBe("PARTIAL")
    expect(r.amountPaid).toBe(50)
    expect(r.balance).toBe(150)
    expect(r.fullyPaid).toBe(false)
  })

  it("accumulates prior payments", () => {
    const r = computePaymentResult(200, 50, 50)
    expect(r.amountPaid).toBe(100)
    expect(r.balance).toBe(100)
    expect(r.status).toBe("PARTIAL")
  })

  it("marks PAID when payments reach the total", () => {
    const r = computePaymentResult(200, 150, 50)
    expect(r.status).toBe("PAID")
    expect(r.amountPaid).toBe(200)
    expect(r.balance).toBe(0)
    expect(r.fullyPaid).toBe(true)
  })

  it("clamps overpayment to the total", () => {
    const r = computePaymentResult(200, 150, 100)
    expect(r.amountPaid).toBe(200)
    expect(r.balance).toBe(0)
    expect(r.status).toBe("PAID")
  })

  it("handles cents without drift", () => {
    const r = computePaymentResult(99.99, 33.33, 33.33)
    expect(r.amountPaid).toBe(66.66)
    expect(r.balance).toBe(33.33)
  })

  it("exact single full payment", () => {
    const r = computePaymentResult(120.5, 0, 120.5)
    expect(r.fullyPaid).toBe(true)
    expect(r.balance).toBe(0)
  })
})

describe("computeInvoiceTotals", () => {
  it("taxes parts + labor at the rate (all taxable)", () => {
    const r = computeInvoiceTotals([{ qty: 1, unitPrice: 100 }], 50, 9.25)
    expect(r.subtotal).toBe(150)
    expect(r.taxAmount).toBe(13.88) // 150 * 0.0925 = 13.875 → 13.88
    expect(r.total).toBe(163.88)
  })

  it("excludes non-taxable lines from tax but not from subtotal", () => {
    const r = computeInvoiceTotals(
      [{ qty: 1, unitPrice: 100, taxable: true }, { qty: 1, unitPrice: 200, taxable: false }],
      0,
      10
    )
    expect(r.subtotal).toBe(300)
    expect(r.taxAmount).toBe(10) // only the $100 line taxed
    expect(r.total).toBe(310)
  })

  it("handles fractional (hourly) quantities", () => {
    const r = computeInvoiceTotals([{ qty: 1.5, unitPrice: 90 }], 0, 9.25)
    expect(r.subtotal).toBe(135)
    expect(r.taxAmount).toBe(12.49) // 135 * 0.0925 = 12.4875 → 12.49
  })

  it("zero tax rate", () => {
    const r = computeInvoiceTotals([{ qty: 2, unitPrice: 25 }], 0, 0)
    expect(r.taxAmount).toBe(0)
    expect(r.total).toBe(50)
  })

  it("works for a labor-less retail sale cart (POS reuses this directly)", () => {
    const r = computeInvoiceTotals(
      [{ qty: 2, unitPrice: 9.99, taxable: true }, { qty: 1, unitPrice: 14.99, taxable: true }],
      0,
      9.25
    )
    expect(r.subtotal).toBe(34.97)
    expect(r.taxAmount).toBe(3.23) // 34.97 * 0.0925 = 3.235... -> 3.23 (bankers-safe round half up not required here)
    expect(r.total).toBe(38.2)
  })
})
