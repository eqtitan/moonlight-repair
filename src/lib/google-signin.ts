// "Sign in with Google" (OpenID Connect, authorization code + PKCE).
//
// Google only vouches for an email address; Moonlight decides who that is.
// A Google account gets in only when its verified email matches the owner
// email set in Settings or an active staff account. Nothing is ever created
// from a Google sign-in. Off by default; passwords keep working as a fallback,
// and the owner password can never be switched off.
import { createHash, randomBytes } from "node:crypto"
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose"

export const GOOGLE_KEYS = {
  enabled: "google_signin_enabled",
  clientId: "google_client_id",
  clientSecret: "google_client_secret",
  ownerEmail: "google_owner_email",
  requireForStaff: "google_require_for_staff",
} as const

export const CALLBACK_PATH = "/api/auth/google/callback"
export const START_PATH = "/api/auth/google/start"
export const FLOW_COOKIE = "bench_google_flow"
export const FLOW_MAX_AGE_SEC = 10 * 60

/**
 * Google's endpoints. The GOOGLE_OIDC_* environment variables exist only so
 * the end-to-end tests can point at a stand-in server; they are never read
 * from Settings, so nothing in the app can redirect sign-ins elsewhere.
 */
export function googleEndpoints(env: Record<string, string | undefined> = process.env) {
  return {
    authUrl: env.GOOGLE_OIDC_AUTH_URL || "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: env.GOOGLE_OIDC_TOKEN_URL || "https://oauth2.googleapis.com/token",
    jwksUrl: env.GOOGLE_OIDC_JWKS_URL || "https://www.googleapis.com/oauth2/v3/certs",
    issuers: env.GOOGLE_OIDC_ISSUER ? [env.GOOGLE_OIDC_ISSUER] : ["https://accounts.google.com", "accounts.google.com"],
  }
}

export type GoogleConfig = { enabled: boolean; clientId: string; clientSecret: string; ownerEmail: string; requireForStaff: boolean }

export function googleConfig(s: Record<string, string | undefined>): GoogleConfig {
  const clientId = (s[GOOGLE_KEYS.clientId] ?? "").trim()
  const clientSecret = (s[GOOGLE_KEYS.clientSecret] ?? "").trim()
  const enabled = s[GOOGLE_KEYS.enabled] === "true" && !!clientId && !!clientSecret
  return {
    enabled,
    clientId,
    clientSecret,
    ownerEmail: normalizeEmail(s[GOOGLE_KEYS.ownerEmail] ?? ""),
    // Only meaningful while Google sign-in actually works.
    requireForStaff: enabled && s[GOOGLE_KEYS.requireForStaff] === "true",
  }
}

export function normalizeEmail(v: string): string {
  return v.trim().toLowerCase()
}

/** Where Google sends people back to: the staff address plus the callback path. */
export function redirectUri(staffBaseUrl: string): string {
  return staffBaseUrl.replace(/\/+$/, "") + CALLBACK_PATH
}

const b64url = (buf: Buffer) => buf.toString("base64url")

/** One sign-in attempt's secrets: CSRF state, PKCE verifier, and the ID token nonce. */
export function newFlow() {
  const verifier = b64url(randomBytes(32))
  return {
    state: b64url(randomBytes(24)),
    nonce: b64url(randomBytes(24)),
    verifier,
    challenge: pkceChallenge(verifier),
  }
}

export function pkceChallenge(verifier: string): string {
  return b64url(createHash("sha256").update(verifier).digest())
}

export function authorizationUrl(authUrl: string, p: { clientId: string; redirectUri: string; state: string; nonce: string; challenge: string }): string {
  const u = new URL(authUrl)
  u.search = new URLSearchParams({
    client_id: p.clientId,
    redirect_uri: p.redirectUri,
    response_type: "code",
    scope: "openid email",
    state: p.state,
    nonce: p.nonce,
    code_challenge: p.challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString()
  return u.toString()
}

export type IdTokenCheck = { ok: true; email: string } | { ok: false; reason: string }

/**
 * Verify Google's ID token: signature against Google's keys, issuer, audience
 * (our client id), expiry, the nonce from this attempt, and a verified email.
 */
export async function verifyIdToken(
  idToken: string,
  opts: { keys: JWTVerifyGetKey | CryptoKey | Uint8Array; issuers: string[]; clientId: string; nonce: string; now?: Date },
): Promise<IdTokenCheck> {
  let payload: Record<string, unknown>
  try {
    const r = await jwtVerify(idToken, opts.keys as JWTVerifyGetKey, {
      issuer: opts.issuers,
      audience: opts.clientId,
      currentDate: opts.now,
      clockTolerance: 60,
    })
    payload = r.payload as Record<string, unknown>
  } catch (e) {
    return { ok: false, reason: `token rejected (${(e as { code?: string }).code ?? "invalid"})` }
  }
  if (payload.nonce !== opts.nonce) return { ok: false, reason: "nonce mismatch" }
  if (payload.email_verified !== true) return { ok: false, reason: "email not verified" }
  const email = typeof payload.email === "string" ? normalizeEmail(payload.email) : ""
  if (!email) return { ok: false, reason: "no email" }
  return { ok: true, email }
}

let cachedJwks: { url: string; set: JWTVerifyGetKey } | null = null
export function googleKeys(jwksUrl: string): JWTVerifyGetKey {
  if (!cachedJwks || cachedJwks.url !== jwksUrl) cachedJwks = { url: jwksUrl, set: createRemoteJWKSet(new URL(jwksUrl)) }
  return cachedJwks.set
}

export type StaffLite = { id: string; name: string; email: string | null; role: string; active: boolean }
export type Match = { kind: "owner" } | { kind: "staff"; id: string; name: string; role: string } | { kind: "none" }

/** Who a verified Google email is in Moonlight: the owner, an active staff account, or nobody. */
export function matchAccount(email: string, ownerEmail: string, staff: StaffLite[]): Match {
  const e = normalizeEmail(email)
  if (!e) return { kind: "none" }
  if (ownerEmail && e === normalizeEmail(ownerEmail)) return { kind: "owner" }
  const t = staff.find((s) => s.active && s.email && normalizeEmail(s.email) === e)
  return t ? { kind: "staff", id: t.id, name: t.name, role: t.role } : { kind: "none" }
}

/** Login-page messages for ?google=<code>. Plain words, nothing from Google echoed back. */
export const GOOGLE_ERRORS: Record<string, string> = {
  unknown: "This Google account isn't set up in Moonlight. Ask the owner to add your email under Settings → Team.",
  denied: "Google sign-in was cancelled.",
  expired: "That sign-in took too long or was already used. Try again.",
  failed: "Google sign-in didn't work. Try again, or use your password.",
  busy: "Too many sign-in attempts. Wait a few minutes and try again.",
  nopassword: "Your staff account needs a password set before it can use Google sign-in (Settings → Team).",
}
