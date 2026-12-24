import { describe, it, expect } from "vitest"
import { isPublic } from "./public-paths"

describe("isPublic", () => {
  it("allows exact public paths", () => {
    expect(isPublic("/login")).toBe(true)
    expect(isPublic("/setup")).toBe(true)
  })
  it("allows nested public paths", () => {
    expect(isPublic("/status/TKT-ABC123")).toBe(true)
    expect(isPublic("/api/webhooks/square")).toBe(true)
    expect(isPublic("/api/version")).toBe(true)
  })
  it("blocks admin paths", () => {
    expect(isPublic("/")).toBe(false)
    expect(isPublic("/tickets")).toBe(false)
    expect(isPublic("/settings")).toBe(false)
    expect(isPublic("/api/search")).toBe(false)
    // Customer device photos require a signed-in user.
    expect(isPublic("/api/uploads/abc/def.jpg")).toBe(false)
    // Workbench reports on a ticket are staff-only; only the Workbench API itself (token-auth) is public.
    expect(isPublic("/api/tickets/abc/files/def")).toBe(false)
    expect(isPublic("/api/workbench/pair")).toBe(true)
    expect(isPublic("/api/workbenchx")).toBe(false)
  })
  it("does not allow prefix-spoofing", () => {
    // "/loginx" must not be treated as public just because it starts with "/login"
    expect(isPublic("/loginx")).toBe(false)
    expect(isPublic("/bookings-admin")).toBe(false)
  })
})
