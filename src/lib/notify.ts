import { sendSms } from "@/lib/twilio"
import { sendEmail } from "@/lib/email"
import { logCommunication } from "@/lib/communication"

type Ctx = { customerId?: string | null; ticketId?: string | null }

/** Send an SMS and record it in the communication log. */
export async function sendSmsComm(to: string, body: string, ctx: Ctx = {}): Promise<boolean> {
  const ok = await sendSms(to, body)
  await logCommunication({
    channel: "SMS", recipient: to, body, status: ok ? "SENT" : "FAILED",
    customerId: ctx.customerId, ticketId: ctx.ticketId,
  })
  return ok
}

/** Send an email and record it in the communication log. */
export async function sendEmailComm(to: string, subject: string, html: string, ctx: Ctx = {}): Promise<boolean> {
  const ok = await sendEmail(to, subject, html)
  await logCommunication({
    channel: "EMAIL", recipient: to, subject, body: html, status: ok ? "SENT" : "FAILED",
    customerId: ctx.customerId, ticketId: ctx.ticketId,
  })
  return ok
}
