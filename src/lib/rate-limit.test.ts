import { describe, it, expect, beforeEach, vi } from "vitest"

// rate-limit.ts imports next/headers for getClientIp; the pure parts don't need it.
vi.mock("next/headers", () => ({ headers: async () => new Headers() }))

const { checkRateLimit, isRateLimited, resetRateLimits, clientIpFrom } = await import("./rate-limit")

beforeEach(() => resetRateLimits())

describe("checkRateLimit / isRateLimited", () => {
  it("allows up to the limit, then blocks", () => {
    for (let i = 0; i < 3; i++) expect(checkRateLimit("k", 3, 60_000).ok).toBe(true)
    expect(checkRateLimit("k", 3, 60_000).ok).toBe(false)
    expect(isRateLimited("k", 3)).toBe(true)
  })
  it("peeking doesn't count an attempt", () => {
    for (let i = 0; i < 5; i++) expect(isRateLimited("p", 1)).toBe(false)
    expect(checkRateLimit("p", 1, 60_000).ok).toBe(true)
  })
  it("resets after the window", () => {
    vi.useFakeTimers()
    checkRateLimit("w", 1, 1_000)
    expect(checkRateLimit("w", 1, 1_000).ok).toBe(false)
    vi.advanceTimersByTime(1_001)
    expect(checkRateLimit("w", 1, 1_000).ok).toBe(true)
    vi.useRealTimers()
  })
  it("survives a flood of distinct keys without losing older long-lived ones' semantics", () => {
    for (let i = 0; i < 20_000; i++) checkRateLimit(`flood:${i}`, 5, 60_000)
    // Still functional after pruning.
    expect(checkRateLimit("after-flood", 1, 60_000).ok).toBe(true)
    expect(checkRateLimit("after-flood", 1, 60_000).ok).toBe(false)
  })
})

describe("clientIpFrom", () => {
  const hdrs = (h: Record<string, string>) => (name: string) => h[name] ?? null

  it("prefers the configured trusted proxy header", () => {
    const get = hdrs({ "cf-connecting-ip": "203.0.113.9", "x-forwarded-for": "6.6.6.6" })
    expect(clientIpFrom(get, "CF-Connecting-IP")).toBe("203.0.113.9")
  })
  it("falls back to the first X-Forwarded-For entry", () => {
    expect(clientIpFrom(hdrs({ "x-forwarded-for": "10.0.0.5, 10.0.0.1" }), undefined)).toBe("10.0.0.5")
  })
  it("ignores a configured header that's missing", () => {
    expect(clientIpFrom(hdrs({ "x-forwarded-for": "10.0.0.5" }), "cf-connecting-ip")).toBe("10.0.0.5")
  })
  it("returns 'unknown' with no headers", () => {
    expect(clientIpFrom(hdrs({}), undefined)).toBe("unknown")
  })
})
