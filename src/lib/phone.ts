// Matching phone numbers however they were typed: "(555) 123-4567",
// "555-123-4567" and "+1 555 123 4567" are the same number.

/** The digits that identify a number: the last 10, so a leading 1 or +1 doesn't matter. */
export function phoneKey(v: string): string {
  return v.replace(/\D/g, "").slice(-10)
}

/**
 * Does a stored number match what was typed? A typed number without its area
 * code (7 to 9 digits) matches the end of the stored one; fewer never match.
 */
export function samePhone(stored: string | null, typed: string): boolean {
  const key = phoneKey(typed)
  return key.length >= 7 && phoneKey(stored ?? "").endsWith(key)
}
