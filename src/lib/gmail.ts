// "Connect Gmail": send Moonlight's email as the shop's Gmail account through
// Google's Gmail API, with permission to send and nothing else, instead of
// storing an SMTP password.
//
// Google only redirects back to https:// addresses or to the computer the
// browser runs on, and Moonlight usually lives at http://<server>:7070. So this
// uses Google's "Desktop app" client type, which returns to 127.0.0.1. Nothing
// listens there: the browser shows a page that won't load, and the owner pastes
// that page's address into Settings. State + PKCE tie it to the attempt that
// started it, so a pasted address from anywhere else is refused.
import nodemailer from "nodemailer"
import { googleEndpoints, pkceChallenge } from "@/lib/google-signin"
import { redact, type SendResult } from "@/lib/send-result"

export const GMAIL_KEYS = {
  clientId: "gmail_client_id",
  clientSecret: "gmail_client_secret",
  /** Encrypted (crypto.ts). Never sent to the browser. */
  refreshToken: "gmail_refresh_token",
  address: "gmail_address",
} as const

export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.send"
export const GMAIL_REDIRECT = "http://127.0.0.1:8976/"
export const GMAIL_FLOW_COOKIE = "bench_gmail_flow"
export const GMAIL_FLOW_PURPOSE = "gmail-connect"
export const GMAIL_FLOW_MAX_AGE_SEC = 15 * 60

/** Like GOOGLE_OIDC_*, the overrides are environment-only and exist for the e2e stand-in. */
export function gmailEndpoints(env: Record<string, string | undefined> = process.env) {
  const { authUrl, tokenUrl } = googleEndpoints(env)
  return {
    authUrl,
    tokenUrl,
    revokeUrl: env.GOOGLE_REVOKE_URL || "https://oauth2.googleapis.com/revoke",
    sendUrl: env.GMAIL_SEND_URL || "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
  }
}

export function gmailConnected(s: Record<string, string | undefined>): boolean {
  return !!(s[GMAIL_KEYS.clientId]?.trim() && s[GMAIL_KEYS.clientSecret]?.trim() && s[GMAIL_KEYS.refreshToken])
}

/** Whether Moonlight can send email at all: a connected Gmail account, or SMTP. */
export function emailReady(s: Record<string, string | undefined>): boolean {
  return gmailConnected(s) || !!(s.smtp_host && s.smtp_user && s.smtp_pass)
}

/** Settings `emailReady` looks at. */
export const EMAIL_READY_KEYS = [
  GMAIL_KEYS.clientId, GMAIL_KEYS.clientSecret, GMAIL_KEYS.refreshToken, "smtp_host", "smtp_user", "smtp_pass",
]

export function gmailAuthUrl(authUrl: string, p: { clientId: string; state: string; nonce: string; verifier: string }): string {
  const u = new URL(authUrl)
  u.search = new URLSearchParams({
    client_id: p.clientId,
    redirect_uri: GMAIL_REDIRECT,
    response_type: "code",
    scope: `openid email ${GMAIL_SCOPE}`,
    state: p.state,
    nonce: p.nonce,
    code_challenge: pkceChallenge(p.verifier),
    code_challenge_method: "S256",
    access_type: "offline",
    // Always return a refresh token, also when this account connected before.
    prompt: "consent select_account",
  }).toString()
  return u.toString()
}

export type Pasted = { ok: true; code: string } | { ok: false; error: string }

/** Read the address the owner pasted, and check it answers the attempt this browser started. */
export function parsePastedAddress(pasted: string, state: string): Pasted {
  const text = pasted.trim()
  let u: URL
  try {
    // Some browsers copy the address without its http://.
    u = new URL(/^https?:\/\//i.test(text) ? text : `http://${text}`)
  } catch {
    return { ok: false, error: "That isn't a web address. Copy the whole address from the page that didn't load." }
  }
  if (u.origin !== new URL(GMAIL_REDIRECT).origin) {
    return { ok: false, error: "That's a different page. Copy the address that starts with 127.0.0.1:8976, from the page that didn't load." }
  }
  if (!state || u.searchParams.get("state") !== state) {
    return { ok: false, error: "That address is from an earlier try. Press Connect Gmail and start again." }
  }
  if (u.searchParams.get("error")) return { ok: false, error: "Google says the permission was refused. Press Connect Gmail to try again." }
  const code = u.searchParams.get("code")
  if (!code) return { ok: false, error: "Part of the address is missing. Copy all of it and paste it again." }
  return { ok: true, code }
}

/** Google lets people untick permissions, so "it worked" isn't enough. */
export function grantedSend(scope: string | undefined): boolean {
  return (scope ?? "").split(/\s+/).includes(GMAIL_SCOPE)
}

type GoogleError = { error?: string | { message?: string; status?: string; errors?: { reason?: string }[]; details?: { reason?: string }[] }; error_description?: string }

/** Why Google refused a token request. */
export function describeTokenError(status: number, body: unknown, secrets: (string | null | undefined)[]): string {
  const b = (body ?? {}) as GoogleError
  const code = typeof b.error === "string" ? b.error : ""
  if (code === "invalid_client" || code === "unauthorized_client") {
    return "Google didn't accept the client ID or secret. Check both under Gmail in Settings, and that the client type is Desktop app."
  }
  if (code === "invalid_grant") {
    return "Google no longer accepts this connection. Connect Gmail again in Settings → Integrations. If this happens every week, the Google project is still set to Testing; publish it."
  }
  return `Google said: ${redact(b.error_description || code || `HTTP ${status}`, secrets)}`
}

/** Why the Gmail API refused a message. */
export function describeGmailError(status: number, body: unknown, secrets: (string | null | undefined)[]): string {
  const e = ((body ?? {}) as GoogleError).error
  const o = e && typeof e === "object" ? e : {}
  const reasons = [...(o.errors ?? []), ...(o.details ?? [])].map((r) => r.reason ?? "")
  if (reasons.includes("accessNotConfigured") || reasons.includes("SERVICE_DISABLED")) {
    return "The Gmail API is switched off in your Google project. Enable it there, wait a few minutes, and try again."
  }
  const detail = redact(o.message || `HTTP ${status}`, secrets)
  if (status === 401) return `Google refused the connection (${detail}). Connect Gmail again in Settings → Integrations.`
  if (status === 429 || reasons.some((r) => /limit/i.test(r))) return `Gmail's sending limit was reached (${detail}). Try again later.`
  return `Gmail said: ${detail}`
}

/** Build the message as Gmail's API wants it: a whole RFC 822 email, base64url. */
export async function buildRaw(p: { fromName: string; from: string; to: string; subject: string; html: string }): Promise<string> {
  const t = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "windows" })
  const info = await t.sendMail({
    from: { name: p.fromName, address: p.from },
    to: p.to,
    subject: p.subject,
    html: p.html,
  })
  return (info.message as Buffer).toString("base64url")
}

const TIMEOUT_MS = 15_000

export type TokenReply = { access_token?: string; refresh_token?: string; id_token?: string; scope?: string; expires_in?: number }

/** POST to Google's token endpoint. Never throws; never returns a secret in the error. */
export async function requestToken(params: Record<string, string>): Promise<{ ok: true; body: TokenReply } | { ok: false; error: string }> {
  const secrets = [params.client_secret, params.refresh_token, params.code, params.code_verifier]
  try {
    const res = await fetch(gmailEndpoints().tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const body = await res.json().catch(() => null)
    if (!res.ok || !body) return { ok: false, error: describeTokenError(res.status, body, secrets) }
    return { ok: true, body: body as TokenReply }
  } catch (err) {
    return { ok: false, error: networkError(err, secrets) }
  }
}

function networkError(err: unknown, secrets: (string | null | undefined)[]): string {
  const e = err as { name?: string; message?: string }
  if (e?.name === "TimeoutError" || e?.name === "AbortError") return "Google didn't answer within 15 seconds. Check the internet connection and try again."
  return `Couldn't reach Google: ${redact(e?.message || String(err), secrets)}`
}

export type GmailAccount = { clientId: string; clientSecret: string; refreshToken: string; address: string }

// Access tokens last about an hour; keep the current one in memory only.
let cached: { key: string; token: string; expiresAt: number } | null = null
const cacheKey = (a: GmailAccount) => `${a.clientId}\n${a.clientSecret}\n${a.refreshToken}`

async function accessToken(a: GmailAccount): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  // Empty when it couldn't be decrypted, e.g. a database restored under another JWT_SECRET.
  if (!a.refreshToken) return { ok: false, error: "The saved Gmail connection can't be read. Connect Gmail again in Settings → Integrations." }
  if (cached && cached.key === cacheKey(a) && cached.expiresAt > Date.now()) return { ok: true, token: cached.token }
  const r = await requestToken({ grant_type: "refresh_token", refresh_token: a.refreshToken, client_id: a.clientId, client_secret: a.clientSecret })
  if (!r.ok) return r
  if (!r.body.access_token) return { ok: false, error: "Google's answer had no access token. Try again." }
  cached = { key: cacheKey(a), token: r.body.access_token, expiresAt: Date.now() + Math.max(0, (r.body.expires_in ?? 0) - 60) * 1000 }
  return { ok: true, token: cached.token }
}

/** Send one email as the connected account. */
export async function sendViaGmail(a: GmailAccount, msg: { fromName: string; to: string; subject: string; html: string }): Promise<SendResult> {
  const secrets = [a.clientSecret, a.refreshToken]
  try {
    const raw = await buildRaw({ ...msg, from: a.address })
    for (let attempt = 1; ; attempt++) {
      const t = await accessToken(a)
      if (!t.ok) return t
      const res = await fetch(gmailEndpoints().sendUrl, {
        method: "POST",
        headers: { Authorization: `Bearer ${t.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ raw }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (res.ok) return { ok: true }
      // A 401 means nothing was sent: the token was withdrawn early. Get a new one, once.
      cached = null
      if (res.status === 401 && attempt === 1) continue
      return { ok: false, error: describeGmailError(res.status, await res.json().catch(() => null), [...secrets, t.token]) }
    }
  } catch (err) {
    return { ok: false, error: networkError(err, secrets) }
  }
}

/** Ask Google to cancel the permission. False when Google couldn't be told. */
export async function revokeGmail(refreshToken: string): Promise<boolean> {
  cached = null
  try {
    const res = await fetch(gmailEndpoints().revokeUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: refreshToken }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    return res.ok
  } catch {
    return false
  }
}
