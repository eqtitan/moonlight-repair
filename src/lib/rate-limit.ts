import { headers } from "next/headers"

// Simple in-memory fixed-window limiter. Single-container deployment, so a
// process-local Map is sufficient.
//
// About client IPs: Next only fills in X-Forwarded-For when the client didn't
// send one, so on a direct connection the "IP" is whatever the caller claims.
// Per-IP limits are therefore a convenience, never the only protection —
// every public action also has a limit keyed on something the caller can't
// rotate (the account, the ticket, or a shop-wide cap). Behind a proxy that
// sets a trustworthy header (e.g. Cloudflare Tunnel's CF-Connecting-IP), set
// TRUSTED_PROXY_HEADER to that header name and per-IP limits become exact.
type Bucket = { count: number; resetAt: number }
const buckets = new Map<string, Bucket>()
const MAX_BUCKETS = 10_000

export type RateLimitResult = { ok: boolean; remaining: number; retryAfterSec: number }

function prune(now: number) {
  if (buckets.size < MAX_BUCKETS) return
  for (const [key, b] of buckets) if (b.resetAt <= now) buckets.delete(key)
  // Still full (a flood of distinct live keys): drop the oldest entries.
  // Keys from limits that matter (account, ticket, shop-wide) are few and
  // long-lived; per-IP keys are the ones a flood creates.
  if (buckets.size >= MAX_BUCKETS) {
    let excess = buckets.size - MAX_BUCKETS / 2
    for (const key of buckets.keys()) {
      if (excess-- <= 0) break
      buckets.delete(key)
    }
  }
}

/** Count one attempt against `key` and say whether it's within `limit`. */
export function checkRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now()
  const bucket = buckets.get(key)

  if (!bucket || bucket.resetAt <= now) {
    prune(now)
    buckets.set(key, { count: 1, resetAt: now + windowMs })
    return { ok: true, remaining: limit - 1, retryAfterSec: 0 }
  }

  if (bucket.count >= limit) {
    return { ok: false, remaining: 0, retryAfterSec: Math.ceil((bucket.resetAt - now) / 1000) }
  }

  bucket.count++
  return { ok: true, remaining: limit - bucket.count, retryAfterSec: 0 }
}

/** Whether `key` has already used up `limit`, without counting an attempt. */
export function isRateLimited(key: string, limit: number): boolean {
  const bucket = buckets.get(key)
  return !!bucket && bucket.resetAt > Date.now() && bucket.count >= limit
}

/** Test hook: forget all buckets. */
export function resetRateLimits() {
  buckets.clear()
}

/** Pick the client IP from request headers (see the note at the top). */
export function clientIpFrom(get: (name: string) => string | null, trustedHeader = process.env.TRUSTED_PROXY_HEADER): string {
  if (trustedHeader) {
    const v = get(trustedHeader.toLowerCase())
    if (v) return v.split(",")[0].trim()
  }
  const fwd = get("x-forwarded-for")
  if (fwd) return fwd.split(",")[0].trim()
  return get("x-real-ip") ?? "unknown"
}

/** Best-effort client IP for the current request. */
export async function getClientIp(): Promise<string> {
  const h = await headers()
  return clientIpFrom((name) => h.get(name))
}

/** Convenience: rate-limit the current request by IP for a named action. */
export async function rateLimitByIp(action: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  const ip = await getClientIp()
  return checkRateLimit(`${action}:ip:${ip}`, limit, windowMs)
}
