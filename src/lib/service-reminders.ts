// Pure rules for service reminders ("remind this customer about X on date Y"),
// kept free of Prisma so they can be unit-tested. Dates are shop-local
// "YYYY-MM-DD" strings, like Appointment.appointmentDate.

export const MAX_SEND_ATTEMPTS = 3
/** Due reminders older than this aren't sent by the cron (avoids a burst of stale texts when sending is first switched on). */
export const AUTO_SEND_WINDOW_DAYS = 14
export const MAX_MESSAGE_LENGTH = 480

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/**
 * Today's date (or the date of `now`) as YYYY-MM-DD in the local time zone.
 * On the server that is the shop's zone: see apply-time-zone.ts.
 */
export function localToday(now: Date = new Date()): string {
  return toDateString(now)
}

function toDateString(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

function parse(date: string): Date {
  const [y, m, d] = date.split("-").map(Number)
  return new Date(y, m - 1, d)
}

export function isDateString(s: string): boolean {
  if (!DATE_RE.test(s)) return false
  return toDateString(parse(s)) === s
}

/** Add whole months, clamping to the end of the month (Jan 31 + 1 month = Feb 28/29). */
export function addMonths(date: string, months: number): string {
  const d = parse(date)
  const day = d.getDate()
  const target = new Date(d.getFullYear(), d.getMonth() + months, 1)
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  target.setDate(Math.min(day, lastDay))
  return toDateString(target)
}

export function addDays(date: string, days: number): string {
  const d = parse(date)
  d.setDate(d.getDate() + days)
  return toDateString(d)
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((parse(to).getTime() - parse(from).getTime()) / 86_400_000)
}

export type ReminderVars = { first: string; device: string; business: string; phone: string }

/** Fill {first} {device} {business} {phone}. Unknown placeholders are left as typed. */
export function renderReminderMessage(template: string, vars: ReminderVars): string {
  return template
    .replace(/\{(first|device|business|phone)\}/g, (_, k: keyof ReminderVars) => vars[k] || "")
    .replace(/[ \t]{2,}/g, " ")
    .trim()
}

export function deviceLabel(d: { type: string; brand?: string | null; model?: string | null } | null | undefined): string {
  if (!d) return "computer"
  const name = [d.brand, d.model].filter(Boolean).join(" ").trim()
  return name || d.type.toLowerCase()
}

export type Channel = "SMS" | "EMAIL"
export type Reachability = { phone: string | null; email: string | null; smsOptIn: boolean }
export type ChannelsReady = { sms: boolean; email: boolean }

/**
 * Which channels a reminder can go out on. Texts need the customer's SMS
 * opt-in as well as a phone number; both need the channel to be set up.
 */
export function reminderChannels(c: Reachability, ready: ChannelsReady): Channel[] {
  const out: Channel[] = []
  if (ready.sms && c.smsOptIn && c.phone?.trim()) out.push("SMS")
  if (ready.email && c.email?.trim()) out.push("EMAIL")
  return out
}

/** Plain-English reason a customer can't be reached, or null if they can. */
export function unreachableReason(c: Reachability, ready: ChannelsReady): string | null {
  if (reminderChannels(c, ready).length > 0) return null
  if (!ready.sms && !ready.email) return "No SMS or email is set up in Settings yet"
  const bits: string[] = []
  if (ready.sms) bits.push(c.phone?.trim() ? "not opted in to texts" : "no phone number")
  if (ready.email) bits.push("no email address")
  return `Customer can't be reached: ${bits.join(", ")}`
}

export type ReminderState = {
  dueDate: string
  sentAt: Date | null
  cancelledAt: Date | null
  attempts: number
}

export type ReminderStatus = "cancelled" | "sent" | "failed" | "missed" | "due" | "upcoming"

export function reminderStatus(r: ReminderState, today: string): ReminderStatus {
  if (r.cancelledAt) return "cancelled"
  if (r.sentAt) return "sent"
  if (r.attempts >= MAX_SEND_ATTEMPTS) return "failed"
  if (r.dueDate > today) return "upcoming"
  if (daysBetween(r.dueDate, today) > AUTO_SEND_WINDOW_DAYS) return "missed"
  return "due"
}

/** Should the daily cron try to send this one? */
export function isDueForAutoSend(r: ReminderState, today: string): boolean {
  return reminderStatus(r, today) === "due"
}

export type DueDateCheck = { ok: true; date: string } | { ok: false; error: string }

/** A due date picked in the browser: a real date, not in the past, within 5 years. */
export function checkDueDate(raw: string, today: string): DueDateCheck {
  const date = raw.trim()
  if (!isDateString(date)) return { ok: false, error: "Pick a date" }
  // The browser's "today" can be a day behind the server's (time zones).
  if (date < addDays(today, -1)) return { ok: false, error: "Pick a date that isn't in the past" }
  if (date > addMonths(today, 60)) return { ok: false, error: "Pick a date within 5 years" }
  return { ok: true, date }
}

export function cleanMessage(raw: string): string | null {
  const m = raw.replace(/\r\n/g, "\n").trim().slice(0, MAX_MESSAGE_LENGTH)
  return m || null
}

export type DeliveryResult = { sent: Channel[]; failed: Channel[] }

/**
 * Send one reminder on every channel the customer can be reached on. The
 * senders are passed in so this can be tested without Twilio or SMTP.
 */
export async function deliverReminder(
  channels: Channel[],
  send: { sms: () => Promise<boolean>; email: () => Promise<boolean> },
): Promise<DeliveryResult> {
  const result: DeliveryResult = { sent: [], failed: [] }
  for (const ch of channels) {
    let ok = false
    try {
      ok = await (ch === "SMS" ? send.sms() : send.email())
    } catch {
      ok = false
    }
    ;(ok ? result.sent : result.failed).push(ch)
  }
  return result
}

/** The row update after a send attempt. Any channel getting through counts as sent. */
export function afterDelivery(attempts: number, r: DeliveryResult, now: Date) {
  if (r.sent.length > 0) {
    return { sentAt: now, sentVia: r.sent.join(","), attempts: attempts + 1, lastError: r.failed.length ? `${r.failed.join(",")} failed` : null }
  }
  return { sentAt: null, sentVia: null, attempts: attempts + 1, lastError: r.failed.length ? `${r.failed.join(",")} failed` : "No channel" }
}
