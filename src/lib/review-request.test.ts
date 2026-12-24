import { describe, it, expect } from "vitest"
import { shouldSendReviewRequest, buildReviewRequestSms, buildReviewRequestEmail } from "./review-request"

describe("shouldSendReviewRequest", () => {
  const base = {
    enabled: true,
    reviewLinkUrl: "https://g.page/r/example/review",
    newStatus: "CLOSED",
    reviewRequestSentAt: null as Date | null,
  }

  it("sends when enabled, link set, status CLOSED, never sent before", () => {
    expect(shouldSendReviewRequest(base)).toBe(true)
  })

  it("does not send when feature disabled", () => {
    expect(shouldSendReviewRequest({ ...base, enabled: false })).toBe(false)
  })

  it("does not send when no review link configured", () => {
    expect(shouldSendReviewRequest({ ...base, reviewLinkUrl: "" })).toBe(false)
    expect(shouldSendReviewRequest({ ...base, reviewLinkUrl: null })).toBe(false)
    expect(shouldSendReviewRequest({ ...base, reviewLinkUrl: "   " })).toBe(false)
  })

  it("does not send for non-CLOSED transitions", () => {
    expect(shouldSendReviewRequest({ ...base, newStatus: "READY" })).toBe(false)
    expect(shouldSendReviewRequest({ ...base, newStatus: "CANCELLED" })).toBe(false)
  })

  it("does not resend if already sent (reopen/re-close guard)", () => {
    expect(shouldSendReviewRequest({ ...base, reviewRequestSentAt: new Date("2026-01-01") })).toBe(false)
  })
})

describe("buildReviewRequestSms", () => {
  it("includes business name and review link", () => {
    const sms = buildReviewRequestSms("Bench Repair", "https://g.page/r/abc/review")
    expect(sms).toContain("Bench Repair")
    expect(sms).toContain("https://g.page/r/abc/review")
  })
})

describe("buildReviewRequestEmail", () => {
  it("includes business name and link in subject/body", () => {
    const { subject, body } = buildReviewRequestEmail("Bench Repair", "https://g.page/r/abc/review")
    expect(subject).toContain("Bench Repair")
    expect(body).toContain("https://g.page/r/abc/review")
  })
})
