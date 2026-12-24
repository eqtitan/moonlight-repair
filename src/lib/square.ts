import { getSettings } from "@/lib/settings"

// Only the environment can point this elsewhere (the e2e stand-in); Settings can't.
const linksUrl = () => `${process.env.SQUARE_API_URL ?? "https://connect.squareup.com"}/v2/online-checkout/payment-links`

type SquareLinkResult =
  | { ok: true; id: string; url: string; orderId: string }
  | { ok: false; error: string }

const NOT_SET_UP = "Square isn't set up yet: save the access token and location in Settings first."

function headers(token: string) {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "Square-Version": "2024-01-18" }
}

function squareError(status: number, body: unknown): string {
  const detail = (body as { errors?: { detail?: unknown }[] } | null)?.errors?.[0]?.detail
  return `Square said: ${typeof detail === "string" ? detail.slice(0, 200) : `HTTP ${status}`}`
}

/**
 * The key that makes a repeated request safe: Square answers a double click
 * with the same link. Square refuses a key reused with a different amount and
 * would hand back an old link for the same one, so each new link needs its own:
 * `linksBefore` is how many this invoice already had.
 */
export function squareLinkKey(invoiceId: string, linksBefore: number, amountCents: number): string {
  return `${invoiceId}-${linksBefore}-${amountCents}`
}

export async function createSquarePaymentLink(
  idempotencyKey: string,
  amountCents: number,
  description: string
): Promise<SquareLinkResult> {
  const { square_access_token: token, square_location_id: locationId } = await getSettings(["square_access_token", "square_location_id"])
  if (!token || !locationId) return { ok: false, error: NOT_SET_UP }

  try {
    const res = await fetch(linksUrl(), {
      method: "POST",
      headers: headers(token),
      body: JSON.stringify({
        idempotency_key: idempotencyKey,
        quick_pay: {
          name: description,
          price_money: { amount: amountCents, currency: "USD" },
          location_id: locationId,
        },
      }),
      signal: AbortSignal.timeout(15_000),
    })
    const data = await res.json().catch(() => null)
    if (!res.ok) return { ok: false, error: squareError(res.status, data) }
    const link = data?.payment_link
    if (!link?.id || !link.url || !link.order_id) return { ok: false, error: "Square's answer had no payment link in it." }
    return { ok: true, id: link.id, url: link.url, orderId: link.order_id }
  } catch {
    return { ok: false, error: "Couldn't reach Square. Check the internet connection and try again." }
  }
}

/**
 * Turn a link off so nobody can pay the old amount. `cancelled` is false when
 * Square deleted the link without cancelling its order, which happens when a
 * payment on it was already going through.
 */
export async function deleteSquarePaymentLink(squareId: string): Promise<{ ok: true; cancelled: boolean } | { ok: false; error: string }> {
  const { square_access_token: token } = await getSettings(["square_access_token"])
  if (!token) return { ok: false, error: NOT_SET_UP }
  try {
    const res = await fetch(`${linksUrl()}/${encodeURIComponent(squareId)}`, {
      method: "DELETE", headers: headers(token), signal: AbortSignal.timeout(15_000),
    })
    // Already gone, for example deleted in the Square dashboard.
    if (res.status === 404) return { ok: true, cancelled: true }
    const data = await res.json().catch(() => null)
    if (!res.ok) return { ok: false, error: squareError(res.status, data) }
    return { ok: true, cancelled: !!data?.cancelled_order_id }
  } catch {
    return { ok: false, error: "Couldn't reach Square. Check the internet connection and try again." }
  }
}
