import { describe, it, expect, beforeAll, afterAll, vi } from "vitest"
import { addDays, localToday } from "./service-reminders"
import { formatDateOnly } from "./utils"
import { effectiveTimeZone, isValidTimeZone, timeZoneOptions } from "./time-zone"

// Node re-reads TZ when it changes, so these run a shop in US Eastern time
// whatever machine runs the tests.
describe("shop time zone (America/New_York)", () => {
  let saved: string | undefined
  beforeAll(() => { saved = process.env.TZ; process.env.TZ = "America/New_York" })
  afterAll(() => { if (saved === undefined) delete process.env.TZ; else process.env.TZ = saved })

  it("an evening in Eastern time is still that day, not tomorrow's UTC date", () => {
    // 8:30pm EST on Nov 6 is 01:30 UTC on Nov 7.
    const evening = new Date("2026-11-07T01:30:00Z")
    expect(evening.toISOString().slice(0, 10)).toBe("2026-11-07")
    expect(localToday(evening)).toBe("2026-11-06")
    expect(addDays(localToday(evening), 1)).toBe("2026-11-07")
  })

  it("the day's local bounds contain that evening", () => {
    const day = localToday(new Date("2026-11-07T01:30:00Z"))
    const start = new Date(`${day}T00:00:00`)
    const end = new Date(`${day}T23:59:59.999`)
    expect(start.toISOString()).toBe("2026-11-06T05:00:00.000Z")
    expect(end.getTime()).toBeGreaterThan(new Date("2026-11-07T01:30:00Z").getTime())
  })

  it("a date-only value stored as UTC midnight keeps its day", () => {
    const eta = new Date("2026-11-10") // what the ETA field stores
    expect(new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(eta)).toBe("Nov 9") // the bug
    expect(formatDateOnly(eta, { month: "short", day: "numeric" })).toBe("Nov 10")
    expect(formatDateOnly(eta, { weekday: "long", month: "long", day: "numeric" })).toBe("Tuesday, November 10")
  })

  it("day stepping crosses the DST changes", () => {
    expect(addDays("2026-11-01", 1)).toBe("2026-11-02")
    expect(addDays("2026-03-08", -1)).toBe("2026-03-07")
  })
})

describe("zone names", () => {
  it("accepts IANA zones and UTC, including aliases", () => {
    for (const zone of ["UTC", "America/New_York", "Asia/Kolkata", "Asia/Calcutta", "America/Argentina/Buenos_Aires", "Etc/GMT+5"]) {
      expect(isValidTimeZone(zone), zone).toBe(true)
    }
  })

  it("rejects blanks, offsets and made-up names", () => {
    for (const zone of ["", " ", "+05:00", "-0500", "Mars/Olympus", "America/New_York\n", null, undefined, 5]) {
      expect(isValidTimeZone(zone), String(zone)).toBe(false)
    }
  })

  it("lists UTC first, once, and keeps a valid alias selectable", () => {
    const zones = timeZoneOptions()
    expect(zones[0]).toBe("UTC")
    expect(zones.filter((z) => z === "UTC")).toHaveLength(1)
    expect(zones).toContain("America/Denver")
    expect(timeZoneOptions("Mars/Olympus")).toEqual(zones)
    expect(timeZoneOptions("Asia/Kolkata")).toContain("Asia/Kolkata")
  })
})

describe("which zone applies", () => {
  it("saved, else the process's original TZ, else UTC", () => {
    expect(effectiveTimeZone("Asia/Tokyo", "America/Chicago")).toBe("Asia/Tokyo")
    expect(effectiveTimeZone("", "America/Chicago")).toBe("America/Chicago")
    expect(effectiveTimeZone("Mars/Olympus", "America/Chicago")).toBe("America/Chicago")
    expect(effectiveTimeZone(null, "")).toBe("UTC")
    expect(effectiveTimeZone(undefined, undefined)).toBe("UTC")
  })

  it("remembers the original TZ across module copies", async () => {
    const saved = process.env.TZ
    const store = globalThis as unknown as { moonlightOriginalTZ?: string }
    try {
      delete store.moonlightOriginalTZ
      process.env.TZ = "America/Chicago"
      vi.resetModules()
      const first = await import("./apply-time-zone")
      first.applyTimeZone("Asia/Tokyo")
      expect(process.env.TZ).toBe("Asia/Tokyo")
      expect(new Date("2026-01-15T03:30:00Z").getHours()).toBe(12)

      vi.resetModules()
      const second = await import("./apply-time-zone")
      expect(second.serverTimeZone()).toBe("America/Chicago")
      second.applyTimeZone("")
      expect(process.env.TZ).toBe("America/Chicago")
    } finally {
      delete store.moonlightOriginalTZ
      if (saved === undefined) delete process.env.TZ
      else process.env.TZ = saved
    }
  })
})
