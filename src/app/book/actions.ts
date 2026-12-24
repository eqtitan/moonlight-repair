"use server"

import { after } from "next/server"
import { prisma } from "@/lib/prisma"
import { buildBookingAlert } from "@/lib/booking-alert"
import { logError } from "@/lib/error-log"
import { sendEmailComm } from "@/lib/notify"
import { getSettings } from "@/lib/settings"
import { checkRateLimit, rateLimitByIp } from "@/lib/rate-limit"

const DEVICE_TYPES = ["Desktop", "Laptop", "Phone", "Tablet", "Other"]

export async function submitBookingAction(
  formData: FormData
): Promise<{ success: true; appointmentId: string } | { success: false; error: string }> {
  // Throttle public booking spam: 5 per hour per IP
  // plus a shop-wide cap, since the claimed IP can be rotated
  const rl = await rateLimitByIp("booking", 5, 60 * 60 * 1000)
  if (!rl.ok || !checkRateLimit("booking:shop", 30, 60 * 60 * 1000).ok) {
    return { success: false, error: "Too many booking attempts. Please try again later." }
  }

  const name = (formData.get("name") as string)?.trim()
  const phone = (formData.get("phone") as string)?.trim()
  const email = (formData.get("email") as string)?.trim() || null
  const serviceType = (formData.get("serviceType") as string)?.trim()
  const issue = (formData.get("notes") as string)?.trim().slice(0, 2000) || null
  // Booking doesn't create a customer yet, so the answer rides along in the
  // notes for whoever converts the appointment. Only names on the list count.
  const heardRaw = (formData.get("referralSource") as string | null)?.trim()
  const heard = heardRaw
    ? await prisma.referralSource.findFirst({ where: { name: heardRaw, active: true }, select: { name: true } })
    : null
  const notes = [issue, heard ? `Heard about us: ${heard.name}` : null].filter(Boolean).join(" · ") || null
  const appointmentDate = (formData.get("appointmentDate") as string)?.trim()
  const appointmentTime = (formData.get("appointmentTime") as string)?.trim()

  if (!name || !phone) return { success: false, error: "Name and phone are required" }
  if (!serviceType || !DEVICE_TYPES.includes(serviceType))
    return { success: false, error: "Invalid device type" }
  if (!appointmentDate || !appointmentTime)
    return { success: false, error: "Date and time are required" }

  const appointment = await prisma.appointment.create({
    data: {
      guestName: name,
      guestPhone: phone,
      guestEmail: email,
      serviceType,
      notes,
      appointmentDate,
      appointmentTime,
      status: "PENDING",
    },
  })

  // Tell the shop, after the customer has their answer: a slow or broken mail
  // server must not hold up or fail a booking that is already saved.
  after(async () => {
    try {
      const { business_email } = await getSettings(["business_email"])
      if (!business_email?.trim()) return
      const { subject, body } = buildBookingAlert(
        { name, phone, email, serviceType, notes, date: appointmentDate, time: appointmentTime },
        process.env.NEXTAUTH_URL ?? "",
      )
      await sendEmailComm(business_email.trim(), subject, body)
    } catch (err) {
      await logError("Booking alert", err)
    }
  })

  return { success: true, appointmentId: appointment.id.slice(-8).toUpperCase() }
}
