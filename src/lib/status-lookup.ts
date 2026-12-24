import { checkRateLimit, getClientIp, isRateLimited } from "@/lib/rate-limit"

// Guessing limit for the public /status/<code> lookups (page views and quote
// responses). Only misses count: a customer opening their own link never
// gets throttled, while someone trying codes from one address runs out fast.
//
// Deliberately no shop-wide cap: anyone could trip it on purpose and make
// every customer's link show "not found". The real protection is the code
// itself — ~50 random bits (see ticket-code.ts) can't be guessed even
// without a limit; this just keeps noisy guessers out of the logs.
const WINDOW_MS = 60 * 60 * 1000
const PER_IP_MISSES = 20

/** True when this caller has used up its lookup misses. */
export async function statusLookupBlocked(): Promise<boolean> {
  const ip = await getClientIp()
  return isRateLimited(`status-miss:ip:${ip}`, PER_IP_MISSES)
}

/** Record a lookup for a code that matched no ticket. */
export async function recordStatusMiss(): Promise<void> {
  const ip = await getClientIp()
  checkRateLimit(`status-miss:ip:${ip}`, PER_IP_MISSES, WINDOW_MS)
}
