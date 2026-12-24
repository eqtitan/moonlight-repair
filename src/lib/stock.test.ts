import { describe, it, expect } from "vitest"
import { stockCommittedAt, commitsStock, tracksStock } from "./stock"

describe("ticket stock timing", () => {
  it("takes stock when the repair starts, not when quoting", () => {
    for (const s of ["INTAKE", "DIAGNOSE", "QUOTE_SENT", "APPROVED", "CANCELLED"]) expect(stockCommittedAt(s)).toBe(false)
    for (const s of ["IN_REPAIR", "READY", "CLOSED"]) expect(stockCommittedAt(s)).toBe(true)
  })
  it("commits on the move into repair, and only once", () => {
    expect(commitsStock("APPROVED", "IN_REPAIR")).toBe(true)
    expect(commitsStock("QUOTE_SENT", "READY")).toBe(true) // skipping ahead still takes stock
    expect(commitsStock("IN_REPAIR", "READY")).toBe(false)
    expect(commitsStock("READY", "CLOSED")).toBe(false)
  })
  it("never commits on cancel", () => {
    expect(commitsStock("QUOTE_SENT", "CANCELLED")).toBe(false)
  })
  it("only physical parts carry stock", () => {
    expect(tracksStock("PART")).toBe(true)
    expect(tracksStock("SERVICE")).toBe(false)
    expect(tracksStock("CUSTOM")).toBe(false)
  })
})
