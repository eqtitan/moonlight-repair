import { describe, it, expect } from "vitest"
import { escapeHtml, safeHref, greeting } from "./html"
import { buildStatusEmail } from "./email"
import { buildReviewRequestEmail } from "./review-request"
import { buildSaleReceiptEmail } from "./sale-receipt"

const EVIL = `<a href="http://phish.test">Click</a><script>x()</script>`

describe("escapeHtml", () => {
  it("escapes the HTML-significant characters", () => {
    expect(escapeHtml(`<b>"Tom's" & co</b>`)).toBe("&lt;b&gt;&quot;Tom&#39;s&quot; &amp; co&lt;/b&gt;")
  })
  it("handles numbers and empty values", () => {
    expect(escapeHtml(42)).toBe("42")
    expect(escapeHtml(null)).toBe("")
    expect(escapeHtml(undefined)).toBe("")
  })
})

describe("safeHref", () => {
  it("allows http and https", () => {
    expect(safeHref("https://g.page/r/abc/review")).toBe("https://g.page/r/abc/review")
    expect(safeHref("http://192.168.1.10:7070/status/X")).toBe("http://192.168.1.10:7070/status/X")
  })
  it("rejects other schemes", () => {
    expect(safeHref("javascript:alert(1)")).toBe("")
    expect(safeHref("data:text/html,<b>")).toBe("")
    expect(safeHref("")).toBe("")
  })
  it("escapes quotes so the attribute can't be broken out of", () => {
    expect(safeHref('https://x.test/" onclick="y')).toBe("https://x.test/&quot; onclick=&quot;y")
  })
})

describe("email builders escape untrusted text", () => {
  it("status emails", () => {
    const msg = JSON.parse(buildStatusEmail("READY", EVIL, "TKT-ABCDE-FGHJK", EVIL, EVIL, "http://shop.test")!)
    expect(msg.body).not.toContain("<script>")
    expect(msg.body).not.toContain('href="http://phish.test"')
    expect(msg.body).toContain('href="http://shop.test/status/TKT-ABCDE-FGHJK"')
  })
  it("review request emails", () => {
    const { body } = buildReviewRequestEmail(EVIL, "javascript:alert(1)")
    expect(body).not.toContain("<script>")
    expect(body).not.toContain('href="javascript:')
  })
  it("sale receipt emails", () => {
    const { body } = buildSaleReceiptEmail(EVIL, {
      id: "sale1234567890",
      subtotal: 1,
      taxRate: 0,
      taxAmount: 0,
      total: 1,
      paymentMethod: "CASH",
      items: [{ name: EVIL, quantity: 1, unitPrice: 1 }],
    })
    expect(body).not.toContain("<script>")
    expect(body).not.toContain('href="http://phish.test"')
  })
})

describe("greeting", () => {
  it("greets by first name", () => {
    expect(greeting("Sam Rivera")).toBe("<p>Hi Sam,</p>")
    expect(greeting("  Marty  ")).toBe("<p>Hi Marty,</p>")
  })
  it("falls back without a name", () => {
    expect(greeting(null)).toBe("<p>Hi,</p>")
    expect(greeting("   ")).toBe("<p>Hi,</p>")
  })
  it("escapes the name (public booking names are untrusted)", () => {
    expect(greeting("<script>x</script> Smith")).toBe("<p>Hi &lt;script&gt;x&lt;/script&gt;,</p>")
  })
})
