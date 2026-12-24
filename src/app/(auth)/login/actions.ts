"use server"

import { redirect } from "next/navigation"
import { validatePassword, validateTechnician, createSession } from "@/lib/auth"
import { logAudit } from "@/lib/audit"
import { checkRateLimit, isRateLimited, rateLimitByIp } from "@/lib/rate-limit"
import { getSettings } from "@/lib/settings"
import { GOOGLE_KEYS, googleConfig } from "@/lib/google-signin"

const WINDOW_MS = 15 * 60 * 1000
// Per account, counting failures only. This is the limit that actually stops
// password guessing: the caller can claim any IP, but not another account.
const ACCOUNT_FAILURE_LIMIT = 10
const LOCKED = { error: "Too many failed attempts for this account. Try again in 15 min." }

export async function loginAction(formData: FormData) {
  const password = formData.get("password") as string
  const email = (formData.get("email") as string)?.trim() || ""
  if (!password) return { error: "Password required" }

  // Throttle brute-force attempts: 8 tries per 15 min per IP
  const rl = await rateLimitByIp("login", 8, WINDOW_MS)
  if (!rl.ok) {
    return { error: `Too many attempts. Try again in ${Math.ceil(rl.retryAfterSec / 60)} min.` }
  }

  const accountKey = `login-fail:account:${email ? email.toLowerCase() : "admin"}`
  if (isRateLimited(accountKey, ACCOUNT_FAILURE_LIMIT)) return LOCKED

  // Tech login path: email provided
  if (email) {
    // The owner can require Google for staff; the owner password always works.
    if (googleConfig(await getSettings(Object.values(GOOGLE_KEYS))).requireForStaff) {
      return { error: "Staff sign in with Google here. Use the Sign in with Google button." }
    }
    const tech = await validateTechnician(email, password)
    if (!tech) {
      checkRateLimit(accountKey, ACCOUNT_FAILURE_LIMIT, WINDOW_MS)
      return { error: "Invalid email or password" }
    }
    await createSession(tech)
    await logAudit("auth.login", "technician", tech.uid, tech.name)
    redirect("/")
  }

  // Admin path: password only
  const valid = await validatePassword(password)
  if (!valid) {
    checkRateLimit(accountKey, ACCOUNT_FAILURE_LIMIT, WINDOW_MS)
    return { error: "Invalid password" }
  }
  await createSession()
  await logAudit("auth.login", "admin", "admin", "Admin")
  redirect("/")
}
