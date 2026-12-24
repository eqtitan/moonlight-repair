import { describe, it, expect } from "vitest"
import { buildStatusSms } from "./twilio"
import { buildStatusEmail } from "./email"
import { buildReviewRequestEmail } from "./review-request"
import { buildSaleReceiptEmail } from "./sale-receipt"

const URL = "https://status.example.test"

describe("quote-ready messages", () => {
  it("text gives the amount and the approve-online link", () => {
    const sms = buildStatusSms("QUOTE_SENT", "Dell XPS 13", "TKT-ABCDE-FGHJK", "212-555-0100", URL, "$162.78")!
    expect(sms).toContain("$162.78 incl. tax")
    expect(sms).toContain(`${URL}/status/TKT-ABCDE-FGHJK`)
    expect(sms).not.toContain("to approve.") // the old "please call us to approve" wording
  })
  it("text still reads cleanly without an amount", () => {
    const sms = buildStatusSms("QUOTE_SENT", "Dell XPS 13", "TKT-ABCDE-FGHJK", "212-555-0100", URL)!
    expect(sms).toContain("Your repair quote for your Dell XPS 13 is ready. Review and approve")
  })
  it("email gives the amount (escaped) and an approve link", () => {
    const msg = JSON.parse(buildStatusEmail("QUOTE_SENT", "Dell XPS 13", "TKT-ABCDE-FGHJK", "Shop", "212-555-0100", URL, "$162.78")!)
    expect(msg.body).toContain("<strong>$162.78</strong> including tax")
    expect(msg.body).toContain("Review and approve your quote")
    expect(msg.body).toContain(`href="${URL}/status/TKT-ABCDE-FGHJK"`)
  })
  it("other statuses are unchanged", () => {
    expect(buildStatusSms("READY", "Dell XPS 13", "TKT-ABCDE-FGHJK", "", URL)).toBe(
      `Good news! Your Dell XPS 13 is repaired and ready for pickup. Track: ${URL}/status/TKT-ABCDE-FGHJK`,
    )
  })
})

describe("customer emails greet by name", () => {
  it("status email", () => {
    const msg = JSON.parse(buildStatusEmail("READY", "Dell XPS 13", "TKT-ABCDE-FGHJK", "Shop", "", URL, null, "Marty")!)
    expect(msg.body.startsWith("<p>Hi Marty,</p>")).toBe(true)
  })
  it("status email without a name keeps the old greeting", () => {
    const msg = JSON.parse(buildStatusEmail("READY", "Dell XPS 13", "TKT-ABCDE-FGHJK", "Shop", "", URL)!)
    expect(msg.body.startsWith("<p>Hi,</p>")).toBe(true)
  })
  it("review request and sale receipt", () => {
    expect(buildReviewRequestEmail("Shop", "https://g.page/r/x/review", "Marty").body.startsWith("<p>Hi Marty,</p>")).toBe(true)
    const sale = { id: "sale_abcdefgh", items: [{ name: "Cable", quantity: 1, unitPrice: 10 }], subtotal: 10, taxRate: 0, taxAmount: 0, total: 10, paymentMethod: "CASH" }
    expect(buildSaleReceiptEmail("Shop", sale as never, "Marty").body.startsWith("<p>Hi Marty,</p>")).toBe(true)
  })
})
