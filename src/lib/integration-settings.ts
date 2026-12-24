// Which Settings-tab keys are credentials, and how a save is applied.
// Pure so it can be unit-tested; used by settings/page.tsx and actions.ts.
import { isValidTimeZone, TIME_ZONE_KEY } from "./time-zone"

/** Shop configuration on the Integrations tab that managers may edit. */
export const BUSINESS_CONFIG_KEYS = [
  "tax_rate_default",
  "warranty_days_default",
  "working_hours_start",
  "working_hours_end",
  "working_days",
  TIME_ZONE_KEY,
] as const

/** Third-party account settings: only the owner (ADMIN) may change these. */
export const CREDENTIAL_KEYS = [
  "square_access_token",
  "square_location_id",
  "square_webhook_key",
  "twilio_account_sid",
  "twilio_auth_token",
  "twilio_from_number",
  "google_maps_api_key",
  "gmail_client_id",
  "gmail_client_secret",
  "smtp_host",
  "smtp_port",
  "smtp_user",
  "smtp_pass",
  "smtp_from",
  "google_signin_enabled",
  "google_client_id",
  "google_client_secret",
  "google_owner_email",
  "google_require_for_staff",
] as const

/** Secret values are never sent to the browser; a blank field means "keep". */
export const SECRET_KEYS = [
  "square_access_token",
  "square_webhook_key",
  "twilio_auth_token",
  "google_maps_api_key",
  "smtp_pass",
  "gmail_client_secret",
  "google_client_secret",
] as const

const SECRET_SET = new Set<string>(SECRET_KEYS)

/**
 * Turn a submitted Integrations form into the settings to write.
 * - Non-admins only ever write BUSINESS_CONFIG_KEYS.
 * - A blank secret keeps the stored value (the form never contains it).
 */
export function integrationWrites(
  get: (key: string) => string | null,
  isAdmin: boolean
): [string, string][] {
  const keys: readonly string[] = isAdmin ? [...BUSINESS_CONFIG_KEYS, ...CREDENTIAL_KEYS] : BUSINESS_CONFIG_KEYS
  const writes: [string, string][] = []
  for (const key of keys) {
    const val = get(key)
    if (val === null) continue
    if (SECRET_SET.has(key) && val.trim() === "") continue
    writes.push([key, val])
  }
  return writes
}

/** A sales tax percentage from 0 to 100, or null if it isn't one. */
export function parseTaxRate(value: string): number | null {
  const n = value.trim() === "" ? NaN : Number(value)
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null
}

/** Why these writes can't be saved, or null. A blank time zone means "the server's". */
export function integrationError(writes: [string, string][]): string | null {
  for (const [key, val] of writes) {
    if (key === "tax_rate_default" && parseTaxRate(val) === null) return "Tax rate must be a number from 0 to 100"
    if (key === TIME_ZONE_KEY && val !== "" && !isValidTimeZone(val)) return "Unknown time zone"
  }
  return null
}

/** Replace secret values with "" and add `<key>__set` flags for the form. */
export function maskSecrets(settings: Record<string, string>): Record<string, string> {
  const out = { ...settings }
  for (const key of SECRET_KEYS) {
    out[`${key}__set`] = settings[key] ? "true" : ""
    out[key] = ""
  }
  return out
}
