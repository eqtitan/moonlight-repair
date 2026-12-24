import { describe, it, expect } from "vitest"
import { buildSaleReceiptSms, buildSaleReceiptEmail, type ReceiptSale } from "./sale-receipt"

const sale: ReceiptSale = {
  id: "clx1234567890abcdef",
  subtotal: 30,
  taxRate: 9.25,
  taxAmount: 2.78,
  total: 32.78,
  paymentMethod: "CASH",
  items: [{ name: "Screen Protector", quantity: 2, unitPrice: 15 }],
}

describe("buildSaleReceiptSms", () => {
  it("includes business name, total, payment method, and a short sale id", () => {
    const sms = buildSaleReceiptSms("Bench", sale)
    expect(sms).toContain("Bench")
    expect(sms).toContain("$32.78")
    expect(sms).toContain("CASH")
    expect(sms).toContain("0ABCDEF")
  })

  it("does not include a link", () => {
    const sms = buildSaleReceiptSms("Bench", sale)
    expect(sms).not.toContain("http")
  })
})

describe("buildSaleReceiptEmail", () => {
  it("includes subject with business name and sale id", () => {
    const { subject } = buildSaleReceiptEmail("Bench", sale)
    expect(subject).toContain("Bench")
    expect(subject).toContain("0ABCDEF")
  })

  it("includes line items, subtotal, tax, and total in the body", () => {
    const { body } = buildSaleReceiptEmail("Bench", sale)
    expect(body).toContain("Screen Protector")
    expect(body).toContain("&times;2")
    expect(body).toContain("$30.00")
    expect(body).toContain("Tax (9.25%)")
    expect(body).toContain("$2.78")
    expect(body).toContain("$32.78")
    expect(body).toContain("CASH")
  })

  it("omits the tax row when taxRate is 0", () => {
    const { body } = buildSaleReceiptEmail("Bench", { ...sale, taxRate: 0, taxAmount: 0 })
    expect(body).not.toContain("Tax (")
  })

  it("handles multiple line items", () => {
    const multiSale: ReceiptSale = {
      ...sale,
      items: [
        { name: "Screen Protector", quantity: 2, unitPrice: 15 },
        { name: "USB Cable", quantity: 1, unitPrice: 8 },
      ],
    }
    const { body } = buildSaleReceiptEmail("Bench", multiSale)
    expect(body).toContain("Screen Protector")
    expect(body).toContain("USB Cable")
  })
})
