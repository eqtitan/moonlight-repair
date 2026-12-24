import { describe, it, expect } from "vitest"
import { createHmac } from "crypto"
import { safeEqual, verifySquareSignature } from "./secure-compare"

describe("safeEqual", () => {
  it("matches equal strings and rejects different ones", () => {
    expect(safeEqual("abc123", "abc123")).toBe(true)
    expect(safeEqual("abc123", "abc124")).toBe(false)
    expect(safeEqual("abc", "abcd")).toBe(false)
    expect(safeEqual("", "x")).toBe(false)
  })
})

describe("verifySquareSignature", () => {
  const key = "sq-signature-key"
  const url = "https://shop.example.com/api/webhooks/square"
  const body = '{"type":"payment.completed"}'
  const sign = (k: string, u: string, b: string) => createHmac("sha256", k).update(u + b).digest("base64")

  it("accepts Square's signature", () => {
    expect(verifySquareSignature(key, url, body, sign(key, url, body))).toBe(true)
  })
  it("rejects a tampered body, wrong key or wrong URL", () => {
    const sig = sign(key, url, body)
    expect(verifySquareSignature(key, url, body.replace("completed", "updated"), sig)).toBe(false)
    expect(verifySquareSignature("other-key", url, body, sig)).toBe(false)
    expect(verifySquareSignature(key, "http://evil.test/api/webhooks/square", body, sig)).toBe(false)
  })
  it("fails closed with no key or no signature", () => {
    expect(verifySquareSignature("", url, body, sign("", url, body))).toBe(false)
    expect(verifySquareSignature(null, url, body, "anything")).toBe(false)
    expect(verifySquareSignature(key, url, body, null)).toBe(false)
  })
})
