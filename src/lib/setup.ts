// First-run setup: checking the form, then claiming the install.
import { prisma } from "@/lib/prisma"
import { parseTaxRate } from "@/lib/integration-settings"
import { isValidTimeZone, TIME_ZONE_KEY } from "@/lib/time-zone"
import { DEFAULT_INTAKE_TERMS } from "@/lib/intake-terms"

export type SetupInput = { businessName: string; password: string; taxRate: number; timeZone: string }

export function parseSetupForm(formData: FormData): SetupInput | { error: string } {
  const text = (key: string) => {
    const value = formData.get(key)
    return typeof value === "string" ? value : ""
  }
  const businessName = text("businessName").trim()
  const password = text("password")
  const taxRate = parseTaxRate(text("taxRate"))
  const timeZone = text("timeZone")

  if (!businessName) return { error: "Business name is required" }
  if (password.length < 8) return { error: "Password must be at least 8 characters" }
  if (password !== text("confirm")) return { error: "Passwords do not match" }
  if (taxRate === null) return { error: "Enter a sales tax rate from 0 to 100 (0 if you don't charge tax)" }
  if (!isValidTimeZone(timeZone)) return { error: "Choose a time zone" }
  return { businessName, password, taxRate, timeZone }
}

/**
 * Write the whole first-run setup in one transaction. Creating the password row
 * is the claim: a second submission fails on it and writes nothing.
 */
export async function claimSetup(input: Omit<SetupInput, "password">, passwordHash: string): Promise<boolean> {
  const settings: [string, string][] = [
    ["business_name", input.businessName],
    ["tax_rate_default", String(input.taxRate)],
    [TIME_ZONE_KEY, input.timeZone],
    // Replaces the text old migrations seeded.
    ["intake_terms", DEFAULT_INTAKE_TERMS],
  ]
  try {
    await prisma.$transaction(async (tx) => {
      await tx.setting.create({ data: { key: "admin_password_hash", value: passwordHash } })
      // A new password revokes older admin sessions, as in setPassword.
      const current = await tx.setting.findUnique({ where: { key: "admin_session_version" } })
      settings.push(["admin_session_version", String((parseInt(current?.value ?? "0") || 0) + 1)])
      for (const [key, value] of settings) {
        await tx.setting.upsert({ where: { key }, update: { value }, create: { key, value } })
      }
    })
  } catch (err) {
    if ((err as { code?: string }).code === "P2002") return false
    throw err
  }
  return true
}
