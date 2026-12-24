import { describe, it, expect } from "vitest"
import { samePhone } from "./phone"

describe("samePhone", () => {
  it("ignores how either number was typed", () => {
    for (const stored of ["(212) 555-0101", "212-555-0101", "2125550101", "+1 212 555 0101", "1.212.555.0101"]) {
      for (const typed of ["2125550101", "(212) 555-0101", "+12125550101"]) {
        expect(samePhone(stored, typed), `${stored} / ${typed}`).toBe(true)
      }
    }
  })
  it("matches without the area code", () => {
    expect(samePhone("(212) 555-0101", "555-0101")).toBe(true)
  })
  it("refuses other numbers, short input and customers with no phone", () => {
    expect(samePhone("(212) 555-0101", "2125550102")).toBe(false)
    expect(samePhone("(212) 555-0101", "0101")).toBe(false)
    expect(samePhone("(212) 555-0101", "abcdefghij")).toBe(false)
    expect(samePhone("555-0101", "2125550101")).toBe(false)
    expect(samePhone(null, "2125550101")).toBe(false)
  })
})
