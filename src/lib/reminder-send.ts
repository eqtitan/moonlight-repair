import { prisma } from "@/lib/prisma"
import { getSettings } from "@/lib/settings"
import { sendSmsComm, sendEmailComm } from "@/lib/notify"
import { emailReady, EMAIL_READY_KEYS } from "@/lib/gmail"
import { escapeHtml, greeting } from "@/lib/html"
import {
  afterDelivery, deliverReminder, isDueForAutoSend, reminderChannels, unreachableReason,
  type ChannelsReady,
} from "@/lib/service-reminders"

export const REMINDERS_ENABLED_KEY = "reminders_enabled"

export async function remindersEnabled(): Promise<boolean> {
  const s = await getSettings([REMINDERS_ENABLED_KEY])
  return s[REMINDERS_ENABLED_KEY] === "true"
}

/** Whether Twilio and email have the settings their senders need (same checks as twilio.ts / email.ts). */
export async function channelsReady(): Promise<ChannelsReady> {
  const s = await getSettings([
    "twilio_account_sid", "twilio_auth_token", "twilio_from_number", ...EMAIL_READY_KEYS,
  ])
  return {
    sms: !!(s.twilio_account_sid && s.twilio_auth_token && s.twilio_from_number),
    email: emailReady(s),
  }
}

const withCustomer = { customer: { select: { name: true, firstName: true, phone: true, email: true, smsOptIn: true } } } as const

type SendOutcome = { sent: boolean; via?: string; error?: string }

/**
 * Send one reminder now and record the attempt. A reminder that can't reach
 * the customer on any channel is left untouched (no attempt counted), so it
 * goes out once SMS/email is set up or the customer's details are fixed.
 */
export async function sendServiceReminder(id: string, ready?: ChannelsReady): Promise<SendOutcome> {
  const r = await prisma.serviceReminder.findUnique({ where: { id }, include: withCustomer })
  if (!r) return { sent: false, error: "Reminder not found" }
  if (r.cancelledAt) return { sent: false, error: "This reminder was cancelled" }
  if (r.sentAt) return { sent: false, error: "This reminder was already sent" }

  const channelsUp = ready ?? (await channelsReady())
  const channels = reminderChannels(r.customer, channelsUp)
  if (channels.length === 0) return { sent: false, error: unreachableReason(r.customer, channelsUp) ?? "No channel" }

  const business = (await getSettings(["business_name"])).business_name ?? "Moonlight"
  const ctx = { customerId: r.customerId, ticketId: r.ticketId }
  const html = `${greeting(r.customer.firstName ?? r.customer.name)}${r.message
    .split("\n").filter(Boolean).map((p) => `<p>${escapeHtml(p)}</p>`).join("")}`

  const result = await deliverReminder(channels, {
    sms: () => sendSmsComm(r.customer.phone!, r.message, ctx),
    email: () => sendEmailComm(r.customer.email!, `A reminder from ${business}`, html, ctx),
  })
  const update = afterDelivery(r.attempts, result, new Date())
  // Only write if nobody else sent or cancelled it meanwhile.
  await prisma.serviceReminder.updateMany({ where: { id, sentAt: null, cancelledAt: null }, data: update })
  return update.sentAt ? { sent: true, via: update.sentVia! } : { sent: false, error: update.lastError ?? "Send failed" }
}

/** The cron's pass: send every reminder that is due today or in the last two weeks. */
export async function sendDueServiceReminders(today: string) {
  const ready = await channelsReady()
  const candidates = await prisma.serviceReminder.findMany({
    where: { sentAt: null, cancelledAt: null, dueDate: { lte: today } },
    orderBy: { dueDate: "asc" },
    select: { id: true, dueDate: true, sentAt: true, cancelledAt: true, attempts: true },
  })
  let sent = 0, failed = 0, unreachable = 0
  for (const c of candidates.filter((c) => isDueForAutoSend(c, today))) {
    const out = await sendServiceReminder(c.id, ready)
    if (out.sent) sent++
    else if (out.error?.endsWith("failed")) failed++
    else unreachable++
  }
  return { due: candidates.filter((c) => isDueForAutoSend(c, today)).length, sent, failed, unreachable }
}
