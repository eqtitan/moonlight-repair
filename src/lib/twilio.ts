import { getSettings } from "@/lib/settings"
import { describeTwilioError, describeTwilioNetworkError, toE164, type SendResult } from "@/lib/send-result"

/** Send with the saved Twilio settings; says why when it can't. */
export async function trySendSms(to: string, body: string): Promise<SendResult> {
  const settings = await getSettings(["twilio_account_sid", "twilio_auth_token", "twilio_from_number"])
  const { twilio_account_sid: sid, twilio_auth_token: token, twilio_from_number: from } = settings

  if (!sid || !token || !from) {
    return { ok: false, error: "Texting isn't set up yet: save the Twilio Account SID, Auth Token and From number first." }
  }

  // Customers' numbers are stored as typed; Twilio only takes +15551234567.
  const e164 = toE164(to)
  if (!e164) return { ok: false, error: `"${to}" isn't a complete phone number, so it can't be texted.` }

  try {
    const auth = Buffer.from(`${sid}:${token}`).toString("base64")
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ To: e164, From: from, Body: body }).toString(),
      signal: AbortSignal.timeout(15_000),
    })
    if (res.ok) return { ok: true }
    const json = await res.json().catch(() => null)
    return { ok: false, error: describeTwilioError(res.status, json, [token]) }
  } catch (err) {
    return { ok: false, error: describeTwilioNetworkError(err, [token]) }
  }
}

export async function sendSms(to: string, body: string): Promise<boolean> {
  return (await trySendSms(to, body)).ok
}

export function buildStatusSms(
  status: string,
  device: string,
  ticketCode: string,
  businessPhone: string,
  baseUrl: string,
  quoteTotal: string | null = null
): string | null {
  const trackUrl = `${baseUrl}/status/${ticketCode}`
  const amount = quoteTotal ? `: ${quoteTotal} incl. tax` : ""
  switch (status) {
    case "DIAGNOSE":
      return `We're looking at your ${device}. We'll reach out with a quote soon. Track: ${trackUrl}`
    case "QUOTE_SENT":
      return `Your repair quote for your ${device} is ready${amount}. Review and approve it here: ${trackUrl} or call us at ${businessPhone}.`
    case "READY":
      return `Good news! Your ${device} is repaired and ready for pickup. Track: ${trackUrl}`
    default:
      return null
  }
}
