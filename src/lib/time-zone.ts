// The shop's time zone. Pure so it can be unit-tested and used in the browser;
// apply-time-zone.ts puts it into effect on the server.

export const TIME_ZONE_KEY = "time_zone"

/** An IANA zone name such as "America/Denver" or "UTC". Raw offsets don't count. */
export function isValidTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || !/^[A-Za-z][A-Za-z0-9_+\-/]*$/.test(value)) return false
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value })
    return true
  } catch {
    return false
  }
}

/**
 * The zones to offer: UTC, then every IANA zone this runtime knows. `extra`
 * keeps a valid alias (e.g. the browser's own name for its zone) selectable.
 */
export function timeZoneOptions(extra?: string): string[] {
  const zones = ["UTC", ...Intl.supportedValuesOf("timeZone").filter((z) => z !== "UTC")]
  if (extra && isValidTimeZone(extra) && !zones.includes(extra)) zones.push(extra)
  return zones
}

/** Saved setting first, else the zone the process started with, else UTC. */
export function effectiveTimeZone(saved: string | null | undefined, original: string | null | undefined): string {
  return isValidTimeZone(saved) ? saved : original || "UTC"
}
