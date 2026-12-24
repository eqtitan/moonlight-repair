import { NextRequest, NextResponse } from "next/server"
import { safeEqual } from "@/lib/secure-compare"
import { escapeHtml } from "@/lib/html"
import { prisma } from "@/lib/prisma"
import { sendEmailComm, sendSmsComm } from "@/lib/notify"
import { getSetting } from "@/lib/settings"
import { remindersEnabled, sendDueServiceReminders } from "@/lib/reminder-send"
import { addDays, localToday } from "@/lib/service-reminders"

export async function GET(request: NextRequest) {
  const configured = process.env.CRON_SECRET
  if (!configured) return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 500 })
  if (!safeEqual(request.headers.get("x-cron-secret") ?? "", configured)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  // Kill switch for every automatic send from this route (appointment and
  // service reminders). Off until switched on from the Reminders page.
  if (!(await remindersEnabled())) {
    return NextResponse.json({ success: true, skipped: "reminders_enabled is off", appointments: 0, notificationsSent: 0 })
  }

  const tomorrowStr = addDays(localToday(), 1)

  const appointments = await prisma.appointment.findMany({
    where: { appointmentDate: tomorrowStr, status: "CONFIRMED" },
  })

  const [businessName, businessPhone] = await Promise.all([
    getSetting("business_name"),
    getSetting("business_phone"),
  ])

  let sent = 0
  for (const appt of appointments) {
    const name = appt.guestName ?? "there"
    const time = appt.appointmentTime
    const smsBody = `Hi ${name}, this is a reminder of your appointment tomorrow at ${time}${businessPhone ? ` with ${businessName}. Call us at ${businessPhone}` : ""} if you need to reschedule.`

    if (appt.guestPhone) {
      await sendSmsComm(appt.guestPhone, smsBody, { customerId: appt.customerId })
      sent++
    }
    if (appt.guestEmail) {
      await sendEmailComm(
        appt.guestEmail,
        `Appointment reminder — ${tomorrowStr} at ${time}`,
        // guestName comes from the public booking form: escape it.
        `<p>Hi ${escapeHtml(name)},</p><p>This is a reminder of your appointment tomorrow at <strong>${escapeHtml(time)}</strong>.</p>${businessPhone ? `<p>Call us at ${escapeHtml(businessPhone)} if you need to reschedule.</p>` : ""}<p>— ${escapeHtml(businessName)}</p>`,
        { customerId: appt.customerId }
      )
      sent++
    }
  }

  const service = await sendDueServiceReminders(localToday())

  return NextResponse.json({ success: true, appointments: appointments.length, notificationsSent: sent, serviceReminders: service })
}
