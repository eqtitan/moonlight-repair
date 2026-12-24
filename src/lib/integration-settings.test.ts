import { describe, it, expect } from "vitest"
import { integrationWrites, maskSecrets, integrationError, parseTaxRate } from "./integration-settings"

const form = (fields: Record<string, string>) => (key: string) => (key in fields ? fields[key] : null)

describe("integrationWrites", () => {
  const submitted = form({
    tax_rate_default: "9.25",
    square_access_token: "EAAA-new",
    smtp_host: "smtp.example.com",
    smtp_pass: "",
  })

  it("lets a manager save shop config but never credentials", () => {
    const keys = integrationWrites(submitted, false).map(([k]) => k)
    expect(keys).toEqual(["tax_rate_default"])
  })

  it("lets the owner save credentials", () => {
    expect(integrationWrites(submitted, true)).toEqual([
      ["tax_rate_default", "9.25"],
      ["square_access_token", "EAAA-new"],
      ["smtp_host", "smtp.example.com"],
    ])
  })

  it("keeps a saved secret when its field is left blank", () => {
    const keys = integrationWrites(submitted, true).map(([k]) => k)
    expect(keys).not.toContain("smtp_pass")
  })

  it("still allows blanking a non-secret credential field", () => {
    const keys = integrationWrites(form({ smtp_host: "" }), true).map(([k]) => k)
    expect(keys).toContain("smtp_host")
  })
})

describe("maskSecrets", () => {
  it("removes secret values and flags which are set", () => {
    const out = maskSecrets({ smtp_pass: "hunter2", square_access_token: "", smtp_host: "smtp.example.com" })
    expect(out.smtp_pass).toBe("")
    expect(out.smtp_pass__set).toBe("true")
    expect(out.square_access_token__set).toBe("")
    expect(out.smtp_host).toBe("smtp.example.com") // non-secret untouched
    expect(JSON.stringify(out)).not.toContain("hunter2")
  })
})

describe("what may be saved", () => {
  const save = (form: Record<string, string>) => {
    const writes = integrationWrites((key) => form[key] ?? null, false)
    return { writes, error: integrationError(writes) }
  }

  it("managers may set the time zone; blank keeps the server's", () => {
    expect(save({ time_zone: "America/Denver" })).toEqual({ writes: [["time_zone", "America/Denver"]], error: null })
    expect(save({ time_zone: "" })).toEqual({ writes: [["time_zone", ""]], error: null })
  })

  it("refuses an unknown time zone", () => {
    expect(save({ time_zone: "Mars/Olympus" }).error).toBe("Unknown time zone")
  })

  it("takes a three-decimal tax rate, and 0", () => {
    for (const rate of ["8.375", "0", "100"]) expect(save({ tax_rate_default: rate }).error, rate).toBeNull()
    expect(parseTaxRate("8.375")).toBe(8.375)
  })

  it("refuses a blank, negative, over-100 or non-numeric tax rate", () => {
    for (const rate of ["", " ", "-1", "100.001", "abc", "Infinity", "NaN"]) {
      expect(save({ tax_rate_default: rate }).error, rate).toBe("Tax rate must be a number from 0 to 100")
    }
  })
})
