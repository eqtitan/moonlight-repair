"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { getSettings } from "@/lib/settings"
import { sendSmsComm } from "@/lib/notify"
import { requireUser } from "@/lib/auth"

export async function confirmAppointmentAction(appointmentId: string) {
  await requireUser()
  const appt = await prisma.appointment.update({
    where: { id: appointmentId },
    data: { status: "CONFIRMED" },
  })

  // SMS to guest if phone + Twilio
  if (appt.guestPhone) {
    const settings = await getSettings(["business_name", "business_phone"])
    const timeStr = appt.appointmentTime
    const dateStr = appt.appointmentDate
    const msg = `Your ${appt.serviceType} repair appointment at ${settings.business_name ?? "Moonlight"} is confirmed for ${dateStr} at ${timeStr}. Questions? Call ${settings.business_phone ?? "us"}.`
    await sendSmsComm(appt.guestPhone, msg, { customerId: appt.customerId })
  }

  revalidatePath("/appointments")
  return { success: true }
}

export async function cancelAppointmentAction(appointmentId: string) {
  await requireUser()
  await prisma.appointment.update({
    where: { id: appointmentId },
    data: { status: "CANCELLED" },
  })
  revalidatePath("/appointments")
  return { success: true }
}

export async function completeAppointmentAction(appointmentId: string) {
  await requireUser()
  await prisma.appointment.update({
    where: { id: appointmentId },
    data: { status: "COMPLETED" },
  })
  revalidatePath("/appointments")
  return { success: true }
}
