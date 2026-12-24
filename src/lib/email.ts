import nodemailer from "nodemailer"
import { getSettings } from "@/lib/settings"
import { escapeHtml, safeHref, greeting } from "@/lib/html"
import { describeSmtpError, type SendResult } from "@/lib/send-result"
import { decrypt } from "@/lib/crypto"
import { GMAIL_KEYS, gmailConnected, sendViaGmail } from "@/lib/gmail"

/** Send as the connected Gmail account, or with the saved SMTP settings; says why when it can't. */
export async function trySendEmail(to: string, subject: string, html: string): Promise<SendResult> {
  const s = await getSettings(["smtp_host", "smtp_port", "smtp_user", "smtp_pass", "smtp_from", "business_name", ...Object.values(GMAIL_KEYS)])
  if (gmailConnected(s)) {
    const r = await sendViaGmail(
      {
        clientId: s[GMAIL_KEYS.clientId].trim(),
        clientSecret: s[GMAIL_KEYS.clientSecret].trim(),
        refreshToken: decrypt(s[GMAIL_KEYS.refreshToken]),
        address: s[GMAIL_KEYS.address],
      },
      { fromName: s.business_name?.trim() || "Moonlight", to, subject, html },
    )
    if (!r.ok) console.error("Email send error (Gmail):", r.error)
    return r
  }
  if (!s.smtp_host || !s.smtp_user || !s.smtp_pass) {
    return { ok: false, error: "Email isn't set up yet: connect Gmail, or save the SMTP host, username and password first." }
  }

  const transporter = nodemailer.createTransport({
    host: s.smtp_host,
    port: parseInt(s.smtp_port ?? "587"),
    secure: s.smtp_port === "465",
    auth: { user: s.smtp_user, pass: s.smtp_pass },
    // Fail in seconds, not nodemailer's default two minutes.
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  })

  try {
    await transporter.sendMail({
      from: s.smtp_from ?? s.smtp_user,
      to,
      subject,
      html,
    })
    return { ok: true }
  } catch (err) {
    console.error("Email send error:", (err as { code?: string })?.code ?? "", (err as Error)?.message ?? err)
    return { ok: false, error: describeSmtpError(err, [s.smtp_pass]) }
  }
}

export async function sendEmail(to: string, subject: string, html: string): Promise<boolean> {
  return (await trySendEmail(to, subject, html)).ok
}

export function buildStatusEmail(
  status: string,
  deviceLabel: string,
  ticketCode: string,
  businessName: string,
  businessPhone: string,
  appUrl: string,
  quoteTotal: string | null = null,
  customerName: string | null = null
): string | null {
  const hi = greeting(customerName)
  const statusUrl = safeHref(`${appUrl}/status/${ticketCode}`)
  // Subjects are plain text; anything placed in the HTML body is escaped.
  const device = escapeHtml(deviceLabel)
  const messages: Partial<Record<string, { subject: string; body: string }>> = {
    DIAGNOSE: {
      subject: `We're diagnosing your ${deviceLabel} — ${ticketCode}`,
      body: `${hi}<p>We've started diagnosing your <strong>${device}</strong>. We'll reach out soon with a quote.</p><p><a href="${statusUrl}">Track your repair →</a></p>`,
    },
    QUOTE_SENT: {
      subject: `Your repair quote is ready — ${ticketCode}`,
      body: `${hi}<p>Your repair quote for the <strong>${device}</strong> is ready${quoteTotal ? `: <strong>${escapeHtml(quoteTotal)}</strong> including tax` : ""}.</p><p><a href="${statusUrl}">Review and approve your quote →</a></p><p>Questions? Call us at <strong>${escapeHtml(businessPhone)}</strong>.</p>`,
    },
    READY: {
      subject: `Your ${deviceLabel} is ready for pickup! — ${ticketCode}`,
      body: `${hi}<p>Great news — your <strong>${device}</strong> has been repaired and is ready for pickup.</p><p><a href="${statusUrl}">View your ticket →</a></p><p>— ${escapeHtml(businessName)}</p>`,
    },
  }

  const msg = messages[status]
  if (!msg) return null
  return JSON.stringify(msg)
}
