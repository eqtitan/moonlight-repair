import { describe, it, expect } from "vitest"
import { bearerToken, newCode, newToken, normalizeCode, noteText, parseReportSummary, sha256, toSummary, TOKEN_PREFIX } from "./workbench"

describe("pairing codes and tokens", () => {
  it("codes are six digits and keep leading zeros", () => {
    for (let i = 0; i < 200; i++) expect(newCode()).toMatch(/^\d{6}$/)
  })
  it("tokens carry the prefix and 32 random bytes", () => {
    const t = newToken()
    expect(t.startsWith(TOKEN_PREFIX)).toBe(true)
    expect(t.length).toBe(TOKEN_PREFIX.length + 43)
    expect(newToken()).not.toBe(t)
  })
  it("typed codes may contain a space or dash", () => {
    expect(normalizeCode("123456")).toBe("123456")
    expect(normalizeCode("123 456")).toBe("123456")
    expect(normalizeCode("123-456")).toBe("123456")
    expect(normalizeCode("12345")).toBeNull()
    expect(normalizeCode("12345a")).toBeNull()
    expect(normalizeCode(123456)).toBeNull()
  })
  it("only well-formed bearer tokens are accepted", () => {
    const t = newToken()
    expect(bearerToken(`Bearer ${t}`)).toBe(t)
    expect(bearerToken(t)).toBeNull()
    expect(bearerToken("Bearer abc")).toBeNull()
    expect(bearerToken(`Bearer ${t} extra`)).toBeNull()
    expect(bearerToken(null)).toBeNull()
  })
  it("hashes are stable SHA-256 hex", () => {
    expect(sha256("123456")).toBe("8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92")
  })
})

describe("report summary", () => {
  it("accepts lines and optional fields, trims oversized input", () => {
    const s = parseReportSummary(JSON.stringify({ session: "S-1", technician: "Ben", lines: ["Removed temp files.", "x".repeat(900)], extra: 1 }))
    expect(s?.session).toBe("S-1")
    expect(s?.lines[1].length).toBe(500)
    expect(Object.keys(s!)).not.toContain("extra")
  })
  it("rejects anything without a list of strings", () => {
    expect(parseReportSummary("not json")).toBeNull()
    expect(parseReportSummary(JSON.stringify({ lines: "one" }))).toBeNull()
    expect(parseReportSummary(JSON.stringify({ lines: [1] }))).toBeNull()
    expect(parseReportSummary(null)).toBeNull()
  })
  it("the ticket note lists what was done", () => {
    expect(noteText({ session: "S-1", technician: "Ben", lines: ["A.", "B."] })).toBe("Workbench session S-1 by Ben: 2 item(s).\n• A.\n• B.")
  })
})

describe("ticket summary", () => {
  it("shares no money or contact details", () => {
    const s = toSummary({
      ticketCode: "TKT-1", title: "Slow", status: "IN_REPAIR", reportedIssue: "Slow",
      customer: { name: "Rae Reminder" }, device: { type: "Laptop", brand: "Lenovo", model: null, serialNumber: null },
      assignedTo: { name: "Ben S." },
    })
    expect(s).toEqual({
      ticketCode: "TKT-1", title: "Slow", status: "IN_REPAIR", reportedIssue: "Slow",
      customer: { name: "Rae Reminder" }, device: { type: "Laptop", brand: "Lenovo", model: null, serialNumber: null },
      technician: "Ben S.",
    })
  })
})
