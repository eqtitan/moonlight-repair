const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Compute a warranty expiry date from a number of days, measured from `from`.
 * Returns null when days <= 0 (no warranty).
 */
export function computeWarrantyExpiry(days: number, from: Date = new Date()): Date | null {
  if (!days || days <= 0) return null
  return new Date(from.getTime() + Math.floor(days) * DAY_MS)
}

/** Is a warranty (by expiry date) still active at `at`? */
export function isUnderWarranty(expiresAt: Date | null | undefined, at: Date = new Date()): boolean {
  if (!expiresAt) return false
  return new Date(expiresAt).getTime() >= at.getTime()
}
