import { escapeHtml, safeHref, greeting } from "@/lib/html"

/**
 * Should we send a "please leave a review" ask when a ticket transitions to
 * CLOSED? Guards against duplicate asks (ticket reopened + re-closed) and
 * respects the shop-wide enable toggle + configured review link.
 */
export function shouldSendReviewRequest(params: {
  enabled: boolean
  reviewLinkUrl: string | null | undefined
  newStatus: string
  reviewRequestSentAt: Date | null | undefined
}): boolean {
  const { enabled, reviewLinkUrl, newStatus, reviewRequestSentAt } = params
  if (!enabled) return false
  if (!reviewLinkUrl || !reviewLinkUrl.trim()) return false
  if (newStatus !== "CLOSED") return false
  if (reviewRequestSentAt) return false
  return true
}

/** Build the SMS body for a review request. */
export function buildReviewRequestSms(businessName: string, reviewLinkUrl: string): string {
  return `Thanks for choosing ${businessName}! If you have a moment, we'd really appreciate a Google review: ${reviewLinkUrl}`
}

/** Build the email subject + HTML body for a review request. */
export function buildReviewRequestEmail(businessName: string, reviewLinkUrl: string, customerName: string | null = null): { subject: string; body: string } {
  // Only http(s) links are clickable; anything else is shown as plain text.
  const href = safeHref(reviewLinkUrl)
  const link = href ? `<a href="${href}">${escapeHtml(reviewLinkUrl)}</a>` : escapeHtml(reviewLinkUrl)
  return {
    subject: `How did we do? — ${businessName}`,
    body: `${greeting(customerName)}<p>Thanks for choosing <strong>${escapeHtml(businessName)}</strong> for your repair. We'd really appreciate it if you could take a moment to leave us a Google review:</p><p>${link}</p><p>Thank you for your support!</p>`,
  }
}
