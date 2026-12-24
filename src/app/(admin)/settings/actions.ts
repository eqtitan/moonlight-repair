"use server"

import { revalidatePath } from "next/cache"
import { setSetting, getSettings } from "@/lib/settings"
import {
  setPassword,
  validatePassword,
  setTechnicianPassword,
  bumpTechnicianSessionVersion,
  createSession,
  requireRole,
  requireUser,
} from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { canManageTechnician } from "@/lib/roles"
import { integrationWrites, integrationError } from "@/lib/integration-settings"
import { TIME_ZONE_KEY } from "@/lib/time-zone"
import { applyTimeZone } from "@/lib/apply-time-zone"
import { cleanSourceNames, planReferralSourceSync } from "@/lib/referral-sources"
import { parseBenchList, planBenchSync } from "@/lib/benches"
import { trySendEmail } from "@/lib/email"
import { trySendSms } from "@/lib/twilio"
import { looksLikeEmail, toE164 } from "@/lib/send-result"
import { checkRateLimit } from "@/lib/rate-limit"
import { logAudit } from "@/lib/audit"
import { escapeHtml } from "@/lib/html"
import { COMMON_PROBLEMS_KEY, parseCommonProblems, serializeCommonProblems } from "@/lib/common-problems"

const NOT_ALLOWED = "Only the owner can manage manager accounts"

/** Load a technician the current user is allowed to manage, or an error result. */
async function manageableTechnician(actorRole: string, techId: string) {
  const tech = await prisma.technician.findUnique({ where: { id: techId } })
  if (!tech) return { error: "Technician not found" }
  if (!canManageTechnician(actorRole, tech.role)) return { error: NOT_ALLOWED }
  return { tech }
}

export async function saveBusinessInfoAction(formData: FormData) {
  await requireRole("MANAGER")
  const fields = ["business_name", "business_phone", "business_email", "business_address"]
  for (const key of fields) {
    const val = formData.get(key) as string
    if (val !== null) await setSetting(key, val)
  }
  revalidatePath("/settings")
  revalidatePath("/", "layout")
  return { success: true }
}

export async function saveIntegrationAction(formData: FormData) {
  // Managers may change shop config here; credentials are owner-only and
  // blank secret fields mean "keep the saved value" (see integration-settings).
  const user = await requireRole("MANAGER")
  const writes = integrationWrites((key) => formData.get(key) as string | null, user.role === "ADMIN")
  const error = integrationError(writes)
  if (error) return { error }
  for (const [key, val] of writes) await setSetting(key, val)
  const zone = writes.find(([key]) => key === TIME_ZONE_KEY)
  if (zone) applyTimeZone(zone[1])
  revalidatePath("/settings")
  // Dates on other pages change with the zone.
  revalidatePath("/", "layout")
  return { success: true }
}

type TestSendResult = { success: true; to: string } | { error: string }

/**
 * Owner-only: send one test message with the SAVED email or Twilio settings
 * and report the provider's real answer. One try per 10 seconds; each try is
 * audited (recipient and outcome, never credentials).
 */
async function testSend(kind: "email" | "sms", rawTo: string): Promise<TestSendResult> {
  const user = await requireUser()
  if (user.role !== "ADMIN") return { error: "Only the owner can send test messages." }
  const to = kind === "email" ? (rawTo ?? "").trim() : toE164(rawTo ?? "")
  if (!to || (kind === "email" && !looksLikeEmail(to))) {
    return { error: kind === "email" ? "Enter an email address to send the test to." : "Enter a phone number to text, like (555) 555-0100." }
  }
  const limit = checkRateLimit(`test-send:${kind}:${user.uid}`, 1, 10_000)
  if (!limit.ok) return { error: `Wait ${limit.retryAfterSec} seconds before sending another test.` }

  const { business_name } = await getSettings(["business_name"])
  const shop = business_name?.trim() || "your shop"
  const result = kind === "email"
    ? await trySendEmail(
        to,
        `Test email from ${shop} (Moonlight)`,
        `<p>This is a test email from <strong>${escapeHtml(shop)}</strong>, sent from Moonlight's Settings page.</p><p>If you got this, email is working.</p>`,
      )
    : await trySendSms(to, `Test message from ${shop} (Moonlight). If you got this, texts are working.`)

  await logAudit(
    kind === "email" ? "settings.test_email" : "settings.test_sms",
    "setting",
    kind === "email" ? "email" : "twilio",
    result.ok ? `sent to ${to}` : `failed to ${to}: ${result.error}`,
  )
  return result.ok ? { success: true, to } : { error: result.error }
}

export async function sendTestEmailAction(to: string) {
  return testSend("email", to)
}

export async function sendTestSmsAction(to: string) {
  return testSend("sms", to)
}

export async function saveLabelTemplateAction(json: string) {
  await requireRole("MANAGER")
  await setSetting("label_template", json)
  revalidatePath("/settings")
  return { success: true }
}

export async function saveIntakeConfigAction(formData: FormData) {
  await requireRole("MANAGER")
  await setSetting("device_types", (formData.get("device_types") as string) ?? "")
  await setSetting("condition_notes", (formData.get("condition_notes") as string) ?? "")
  const problemsField = formData.get(COMMON_PROBLEMS_KEY)
  if (typeof problemsField === "string") {
    await setSetting(COMMON_PROBLEMS_KEY, serializeCommonProblems(parseCommonProblems(problemsField)))
  }
  const sourcesField = formData.get("referral_sources")
  if (typeof sourcesField === "string") {
    const existing = await prisma.referralSource.findMany()
    const plan = planReferralSourceSync(existing, cleanSourceNames(sourcesField))
    await prisma.$transaction([
      ...plan.create.map((c) => prisma.referralSource.create({ data: c })),
      ...plan.update.map((u) => prisma.referralSource.update({ where: { id: u.id }, data: { active: u.active, sortOrder: u.sortOrder } })),
    ])
  }
  const benchesField = formData.get("benches")
  if (typeof benchesField === "string") {
    const existing = await prisma.bench.findMany()
    const plan = planBenchSync(existing, parseBenchList(benchesField))
    await prisma.$transaction([
      ...plan.create.map((c) => prisma.bench.create({ data: c })),
      ...plan.update.map((u) => prisma.bench.update({ where: { id: u.id }, data: { color: u.color, active: u.active, sortOrder: u.sortOrder } })),
    ])
  }
  revalidatePath("/settings")
  revalidatePath("/customers", "layout")
  revalidatePath("/tickets/new")
  revalidatePath("/book")
  return { success: true }
}

export async function saveReviewRequestConfigAction(formData: FormData) {
  await requireRole("MANAGER")
  await setSetting("review_request_enabled", formData.get("review_request_enabled") === "on" ? "true" : "false")
  await setSetting("review_link_url", ((formData.get("review_link_url") as string) ?? "").trim())
  revalidatePath("/settings")
  return { success: true }
}

export async function saveIntakeTermsAction(formData: FormData) {
  await requireRole("MANAGER")
  const terms = (formData.get("intake_terms") as string) ?? ""
  await setSetting("intake_terms", terms)
  // Bump the version on every save so signed tickets record which text they agreed to.
  const current = parseInt((formData.get("intake_terms_version") as string) ?? "1") || 1
  await setSetting("intake_terms_version", String(current + 1))
  revalidatePath("/settings")
  return { success: true }
}

export async function addTechnicianAction(formData: FormData) {
  const user = await requireRole("MANAGER")
  const name = (formData.get("name") as string)?.trim()
  if (!name) return { error: "Name is required" }
  const email = (formData.get("email") as string)?.trim() || null
  const role = (formData.get("role") as string) === "MANAGER" ? "MANAGER" : "TECH"
  if (!canManageTechnician(user.role, role)) return { error: NOT_ALLOWED }

  if (email) {
    const existing = await prisma.technician.findUnique({ where: { email } })
    if (existing) return { error: "A technician with that email already exists" }
  }

  await prisma.technician.create({ data: { name, email, role } })
  revalidatePath("/settings")
  return { success: true }
}

export async function toggleTechnicianAction(id: string, active: boolean) {
  const user = await requireRole("MANAGER")
  const found = await manageableTechnician(user.role, id)
  if ("error" in found) return { error: found.error }
  await prisma.technician.update({ where: { id }, data: { active } })
  // Deactivation also signs them out of every device right away.
  if (!active) await bumpTechnicianSessionVersion(id)
  revalidatePath("/settings")
  return { success: true }
}

export async function setTechnicianPasswordAction(techId: string, password: string) {
  const user = await requireRole("MANAGER")
  if (!password || password.length < 8) return { error: "Password must be at least 8 characters" }
  const found = await manageableTechnician(user.role, techId)
  if ("error" in found) return { error: found.error }
  const { tech } = found
  if (!tech.email) return { error: "Add an email for this technician before setting a password" }
  await setTechnicianPassword(techId, password)
  revalidatePath("/settings")
  return { success: true }
}

export async function deleteTechnicianAction(id: string) {
  const user = await requireRole("MANAGER")
  const found = await manageableTechnician(user.role, id)
  if ("error" in found) return { error: found.error }
  // Unassign from tickets first
  await prisma.ticket.updateMany({ where: { assignedToId: id }, data: { assignedToId: null } })
  await prisma.technician.delete({ where: { id } })
  revalidatePath("/settings")
  revalidatePath("/tickets")
  return { success: true }
}

export async function changePasswordAction(formData: FormData) {
  await requireRole("ADMIN")
  const current = formData.get("current") as string
  const next = formData.get("password") as string
  const confirm = formData.get("confirm") as string

  if (!next || next.length < 8) return { error: "Password must be at least 8 characters" }
  if (next !== confirm) return { error: "Passwords do not match" }

  const valid = await validatePassword(current)
  if (!valid) return { error: "Current password is incorrect" }

  // setPassword signs the admin out everywhere; keep this browser signed in.
  await setPassword(next)
  await createSession()
  return { success: true }
}
