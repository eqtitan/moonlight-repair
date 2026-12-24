import { createHmac, timingSafeEqual } from "crypto"

/**
 * Constant-time string comparison for secrets and signatures. A plain `===`
 * returns as soon as a character differs, which leaks how much of a guess was
 * right through response timing.
 */
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8")
  const bb = Buffer.from(b, "utf8")
  // timingSafeEqual needs equal lengths; compare against self to keep timing flat.
  if (ab.length !== bb.length) {
    timingSafeEqual(ab, ab)
    return false
  }
  return timingSafeEqual(ab, bb)
}

/**
 * Verify a Square webhook signature: base64 HMAC-SHA256 of
 * notificationUrl + raw body, keyed with the subscription's signature key.
 * Fails closed — no key or no signature is never valid.
 */
export function verifySquareSignature(
  signatureKey: string | null | undefined,
  notificationUrl: string,
  rawBody: string,
  signature: string | null | undefined
): boolean {
  if (!signatureKey || !signature) return false
  const expected = createHmac("sha256", signatureKey).update(notificationUrl + rawBody).digest("base64")
  return safeEqual(expected, signature)
}
