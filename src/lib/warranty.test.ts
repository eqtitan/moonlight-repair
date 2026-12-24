import { describe, it, expect } from "vitest"
import { computeWarrantyExpiry, isUnderWarranty } from "./warranty"

describe("computeWarrantyExpiry", () => {
  it("returns null for zero or negative days", () => {
    expect(computeWarrantyExpiry(0)).toBeNull()
    expect(computeWarrantyExpiry(-5)).toBeNull()
  })

  it("adds the right number of days", () => {
    const from = new Date("2026-01-01T00:00:00Z")
    const exp = computeWarrantyExpiry(90, from)
    expect(exp?.toISOString()).toBe("2026-04-01T00:00:00.000Z")
  })

  it("floors fractional days", () => {
    const from = new Date("2026-01-01T00:00:00Z")
    const exp = computeWarrantyExpiry(1.9, from)
    expect(exp?.toISOString()).toBe("2026-01-02T00:00:00.000Z")
  })
})

describe("isUnderWarranty", () => {
  it("false when no expiry", () => {
    expect(isUnderWarranty(null)).toBe(false)
  })
  it("true when expiry is in the future", () => {
    const future = new Date(Date.now() + 86400000)
    expect(isUnderWarranty(future)).toBe(true)
  })
  it("false when expiry has passed", () => {
    const past = new Date(Date.now() - 86400000)
    expect(isUnderWarranty(past)).toBe(false)
  })
})
