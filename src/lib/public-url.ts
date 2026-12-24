// Base URL for links that leave the shop: status links in texts and emails,
// device QR labels, and the address Square signs webhooks with.
//
// Kept apart from NEXTAUTH_URL on purpose. NEXTAUTH_URL is where staff reach
// the app and decides whether the login cookie is HTTPS-only (see auth.ts),
// so pointing it at a public https:// address would lock staff out on the
// plain-http LAN. Unset, PUBLIC_URL falls back to NEXTAUTH_URL, which is how
// every link worked before it existed.
export function publicUrl(env: Record<string, string | undefined> = process.env): string {
  const url = env.PUBLIC_URL?.trim() || env.NEXTAUTH_URL?.trim() || ""
  return url.replace(/\/+$/, "")
}

/**
 * Whether customer links built on `url` open from a phone off the shop
 * network: https on a public host name. Plain http, localhost, bare IPs and
 * .local/.lan names only work inside the shop.
 */
export function linksArePublic(url: string): boolean {
  let u: URL
  try { u = new URL(url) } catch { return false }
  if (u.protocol !== "https:") return false
  const host = u.hostname.toLowerCase()
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".lan") || host.endsWith(".home.arpa")) return false
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[")) return false
  return host.includes(".")
}
