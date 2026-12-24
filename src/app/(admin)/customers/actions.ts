"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { geocodeAddress } from "@/lib/geocode"
import { requireUser } from "@/lib/auth"
import { readReferralSourceId } from "@/lib/referral-source-db"

export async function createCustomerAction(formData: FormData) {
  await requireUser()
  const firstName = (formData.get("firstName") as string)?.trim() || ""
  const lastName = (formData.get("lastName") as string)?.trim() || ""
  const phone = (formData.get("phone") as string)?.trim() || ""
  const name = `${firstName} ${lastName}`.trim()
  if (!firstName || !lastName) return { error: "First and last name are required" }
  if (phone.replace(/\D/g, "").length < 7) return { error: "A phone number is required" }

  const address = (formData.get("address") as string)?.trim() || null
  let geocodedLat: number | null = null
  let geocodedLng: number | null = null

  if (address) {
    const geo = await geocodeAddress(address)
    if (geo) { geocodedLat = geo.lat; geocodedLng = geo.lng }
  }

  const customer = await prisma.customer.create({
    data: {
      name,
      firstName,
      lastName,
      phone,
      email: (formData.get("email") as string)?.trim() || null,
      address,
      geocodedLat,
      geocodedLng,
      smsOptIn: formData.get("smsOptIn") === "on",
      notes: (formData.get("notes") as string)?.trim() || null,
      referralSourceId: (await readReferralSourceId(formData, "referralSourceId")) ?? null,
    },
  })

  revalidatePath("/customers")
  redirect(`/customers/${customer.id}`)
}

export async function updateCustomerAction(id: string, formData: FormData) {
  await requireUser()
  const firstName = (formData.get("firstName") as string)?.trim() || ""
  const lastName = (formData.get("lastName") as string)?.trim() || ""
  const phone = (formData.get("phone") as string)?.trim() || ""
  const name = `${firstName} ${lastName}`.trim()
  if (!firstName || !lastName) return { error: "First and last name are required" }
  if (phone.replace(/\D/g, "").length < 7) return { error: "A phone number is required" }

  const address = (formData.get("address") as string)?.trim() || null
  let geocodedLat: number | null = null
  let geocodedLng: number | null = null

  if (address) {
    const geo = await geocodeAddress(address)
    if (geo) { geocodedLat = geo.lat; geocodedLng = geo.lng }
  }

  await prisma.customer.update({
    where: { id },
    data: {
      name,
      firstName,
      lastName,
      phone,
      email: (formData.get("email") as string)?.trim() || null,
      address,
      geocodedLat,
      geocodedLng,
      smsOptIn: formData.get("smsOptIn") === "on",
      notes: (formData.get("notes") as string)?.trim() || null,
      referralSourceId: await readReferralSourceId(formData, "referralSourceId"),
    },
  })

  revalidatePath(`/customers/${id}`)
  revalidatePath("/customers")
  return { success: true }
}
