import { prisma } from "@/lib/prisma"

type LogCommArgs = {
  channel: "SMS" | "EMAIL"
  recipient: string
  body: string
  status: "SENT" | "FAILED"
  subject?: string | null
  customerId?: string | null
  ticketId?: string | null
}

/** Record an outbound SMS/email so it shows on the customer/ticket history. Never throws. */
export async function logCommunication(args: LogCommArgs) {
  try {
    await prisma.communication.create({
      data: {
        channel: args.channel,
        recipient: args.recipient,
        body: args.body,
        status: args.status,
        subject: args.subject ?? null,
        customerId: args.customerId ?? null,
        ticketId: args.ticketId ?? null,
      },
    })
  } catch (e) {
    console.error("Failed to write Communication:", e)
  }
}
