// Turning email/SMS provider failures into a sentence the owner can act on.
// Pure (no I/O) so it can be unit-tested; used by email.ts and twilio.ts.

export type SendResult = { ok: true } | { ok: false; error: string }

const MAX_ERROR = 300

/** Remove every saved secret from text a provider sent back, then trim it. */
export function redact(text: string, secrets: (string | null | undefined)[]): string {
  let out = text
  for (const s of secrets) {
    if (s && s.length >= 4) out = out.split(s).join("••••")
  }
  out = out.replace(/\s+/g, " ").trim()
  return out.length > MAX_ERROR ? out.slice(0, MAX_ERROR - 1) + "…" : out
}

type SmtpLikeError = { code?: string; responseCode?: number; response?: string; message?: string; command?: string }

/** A nodemailer error as a reason, with a hint for the usual causes. */
export function describeSmtpError(err: unknown, secrets: (string | null | undefined)[]): string {
  const e = (err ?? {}) as SmtpLikeError
  const detail = redact(e.response || e.message || String(err), secrets)
  // nodemailer wraps socket errors as ECONNECTION/ESOCKET with the cause in the message.
  const raw = `${e.code ?? ""} ${e.message ?? ""}`
  const code = /ECONNREFUSED/.test(raw) ? "ECONNREFUSED" : /ENOTFOUND|EAI_AGAIN/.test(raw) ? "ENOTFOUND" : e.code
  switch (code) {
    case "EAUTH":
      return `The mail server refused the username or password (${detail}). For Gmail, use an App Password, not your normal password.`
    case "ECONNREFUSED":
      return `Couldn't connect to the mail server: connection refused (${detail}). Check the SMTP host and port (Gmail: smtp.gmail.com, 587).`
    case "ENOTFOUND":
    case "EDNS":
      return `Couldn't find the mail server. Check the SMTP host name (${detail}).`
    case "ETIMEDOUT":
    case "ECONNECTION":
    case "ESOCKET":
      return `Couldn't reach the mail server (${detail}). Check the host and port; port 587 for most providers, 465 for SSL.`
    case "EENVELOPE":
      return `The mail server rejected the address (${detail}). Check the To address and the From address.`
  }
  return `The mail server said: ${detail}`
}

type TwilioErrorBody = { code?: number; message?: string }

const TWILIO_HINTS: Record<number, string> = {
  20003: "Check the Account SID and Auth Token.",
  21211: "The To number isn't a valid phone number.",
  21212: "The From number isn't valid. Use your Twilio number in +1… form.",
  21606: "The From number isn't a Twilio number on this account that can send texts.",
  21608: "Trial accounts can only text numbers verified in the Twilio console.",
  21610: "That number has replied STOP, so Twilio won't text it.",
  21614: "The To number can't receive texts (likely a landline).",
}

/** A failed Twilio API response as a reason, with a hint for the usual causes. */
export function describeTwilioError(status: number, body: unknown, secrets: (string | null | undefined)[]): string {
  const b = (body && typeof body === "object" ? body : {}) as TwilioErrorBody
  const code = typeof b.code === "number" ? b.code : undefined
  const message = redact(b.message || `HTTP ${status}`, secrets)
  const hint = (code && TWILIO_HINTS[code]) || (status === 401 ? TWILIO_HINTS[20003] : "")
  return `Twilio said: ${message}${code ? ` (code ${code})` : ""}.${hint ? " " + hint : ""}`
}

/** Network failure (no response at all) reaching Twilio. */
export function describeTwilioNetworkError(err: unknown, secrets: (string | null | undefined)[]): string {
  const e = err as { name?: string; message?: string }
  if (e?.name === "TimeoutError" || e?.name === "AbortError") return "Twilio didn't answer within 15 seconds. Check the internet connection and try again."
  return `Couldn't reach Twilio: ${redact(e?.message || String(err), secrets)}`
}

/** Loose checks so a typo is caught before anything is sent. */
export function looksLikeEmail(v: string): boolean {
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v)
}

/** US numbers: 10 digits, or 11 starting with 1, or any +E.164. Returns +E.164 or null. */
export function toE164(v: string): string | null {
  const t = v.trim()
  if (/^\+[1-9]\d{7,14}$/.test(t.replace(/[\s().-]/g, ""))) return t.replace(/[\s().-]/g, "")
  const d = t.replace(/\D/g, "")
  if (d.length === 10) return `+1${d}`
  if (d.length === 11 && d.startsWith("1")) return `+${d}`
  return null
}
