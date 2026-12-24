import { describe, it, expect } from "vitest"
import { generateTicketCode } from "./ticket-code"

describe("generateTicketCode", () => {
  it("uses the TKT-XXXXX-XXXXX format without ambiguous characters", () => {
    for (let i = 0; i < 200; i++) {
      expect(generateTicketCode()).toMatch(/^TKT-[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/)
    }
  })
  it("doesn't repeat across many codes", () => {
    const seen = new Set(Array.from({ length: 5_000 }, generateTicketCode))
    expect(seen.size).toBe(5_000)
  })
})
