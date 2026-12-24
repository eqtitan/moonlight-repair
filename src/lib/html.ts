// Helpers for building email HTML from untrusted text. Customer names,
// device and part names, notes and even the business name can contain
// characters like < > & " — and the public booking form lets anyone choose
// a name that ends up in a reminder email sent from the shop's account.

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}

/** Escape text for use inside HTML element content or a quoted attribute. */
export function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c])
}

/** An http(s) URL safe to put in href="…", or "" for anything else (javascript:, data:, …). */
export function safeHref(url: string | null | undefined): string {
  const u = (url ?? "").trim()
  return /^https?:\/\//i.test(u) ? escapeHtml(u) : ""
}

/** Opening line for customer emails: "Hi Marty," (first name, escaped), or "Hi," without a name. */
export function greeting(customerName: string | null | undefined): string {
  const first = (customerName ?? "").trim().split(/\s+/)[0]
  return first ? `<p>Hi ${escapeHtml(first)},</p>` : "<p>Hi,</p>"
}
