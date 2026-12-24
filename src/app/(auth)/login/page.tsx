import { isSetupComplete } from "@/lib/auth"
import { redirect } from "next/navigation"
import { LoginForm } from "./login-form"
import { getSettings } from "@/lib/settings"
import { GOOGLE_KEYS, GOOGLE_ERRORS, START_PATH, googleConfig } from "@/lib/google-signin"

export const dynamic = "force-dynamic"

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  if (!(await isSetupComplete())) redirect("/setup")
  const { google } = await searchParams
  const cfg = googleConfig(await getSettings(Object.values(GOOGLE_KEYS)))
  return (
    <LoginForm
      googleStartUrl={cfg.enabled ? START_PATH : null}
      googleError={google ? (GOOGLE_ERRORS[google] ?? GOOGLE_ERRORS.failed) : null}
    />
  )
}
