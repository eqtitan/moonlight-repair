"use server"

import { redirect } from "next/navigation"
import { isSetupComplete, hashPassword, createSession } from "@/lib/auth"
import { parseSetupForm, claimSetup } from "@/lib/setup"
import { applyTimeZone } from "@/lib/apply-time-zone"

export async function setupAction(formData: FormData) {
  const already = await isSetupComplete()
  if (already) redirect("/")

  const input = parseSetupForm(formData)
  if ("error" in input) return input

  const claimed = await claimSetup(input, await hashPassword(input.password))
  if (!claimed) return { error: "Setup was already finished in another window. Reload the page to sign in." }

  applyTimeZone(input.timeZone)
  await createSession()
  redirect("/")
}
