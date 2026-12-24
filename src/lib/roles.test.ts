import { describe, it, expect } from "vitest"
import { hasRole, isRole, canManageTechnician, sessionIsCurrent } from "./roles"

describe("hasRole", () => {
  it("ranks ADMIN > MANAGER > TECH", () => {
    expect(hasRole("ADMIN", "MANAGER")).toBe(true)
    expect(hasRole("MANAGER", "MANAGER")).toBe(true)
    expect(hasRole("TECH", "MANAGER")).toBe(false)
    expect(hasRole("MANAGER", "ADMIN")).toBe(false)
    expect(hasRole("TECH", "TECH")).toBe(true)
  })
  it("rejects unknown or missing roles instead of defaulting to admin", () => {
    expect(hasRole("", "TECH")).toBe(false)
    expect(hasRole("admin", "TECH")).toBe(false)
    expect(hasRole("OWNER", "TECH")).toBe(false)
    expect(isRole(undefined)).toBe(false)
  })
})

describe("canManageTechnician", () => {
  it("lets the owner manage everyone", () => {
    expect(canManageTechnician("ADMIN", "TECH")).toBe(true)
    expect(canManageTechnician("ADMIN", "MANAGER")).toBe(true)
  })
  it("lets managers manage technicians only", () => {
    expect(canManageTechnician("MANAGER", "TECH")).toBe(true)
    expect(canManageTechnician("MANAGER", "MANAGER")).toBe(false)
  })
  it("never lets technicians manage accounts", () => {
    expect(canManageTechnician("TECH", "TECH")).toBe(false)
    expect(canManageTechnician("TECH", "MANAGER")).toBe(false)
  })
})

describe("sessionIsCurrent", () => {
  it("accepts a token stamped with the account's current version", () => {
    expect(sessionIsCurrent(3, 3)).toBe(true)
  })
  it("rejects a token from before a bump", () => {
    expect(sessionIsCurrent(2, 3)).toBe(false)
  })
  it("treats pre-versioning tokens as version 0", () => {
    expect(sessionIsCurrent(undefined, 0)).toBe(true)
    expect(sessionIsCurrent(undefined, 1)).toBe(false)
    expect(sessionIsCurrent("0", 0)).toBe(true) // non-number -> 0
  })
})
