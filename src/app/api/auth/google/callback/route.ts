import { NextResponse, type NextRequest } from "next/server"
import { cookies } from "next/headers"
import { prisma } from "@/lib/prisma"
import { getSettings } from "@/lib/settings"
import { createSession, verifyFlowToken } from "@/lib/auth"
import { isRole } from "@/lib/roles"
import { logAudit } from "@/lib/audit"
import { logError } from "@/lib/error-log"
import { rateLimitByIp } from "@/lib/rate-limit"
import {
  GOOGLE_KEYS, FLOW_COOKIE, CALLBACK_PATH,
  googleConfig, googleEndpoints, googleKeys, redirectUri, verifyIdToken, matchAccount,
} from "@/lib/google-signin"

export const dynamic = "force-dynamic"

/** Step 2: Google sends the browser back here with a one-time code. */
export async function GET(req: NextRequest) {
  const cfg = googleConfig(await getSettings(Object.values(GOOGLE_KEYS)))
  if (!cfg.enabled) return new NextResponse("Not found", { status: 404 })

  const base = process.env.NEXTAUTH_URL ?? ""
  const toLogin = (code: string) => NextResponse.redirect(new URL(`/login?google=${code}`, base))

  const rl = await rateLimitByIp("google-callback", 20, 10 * 60 * 1000)
  if (!rl.ok) return toLogin("busy")

  // The attempt this browser started; one use only.
  const jar = await cookies()
  const flow = await verifyFlowToken("google-signin", jar.get(FLOW_COOKIE)?.value)
  jar.set(FLOW_COOKIE, "", { maxAge: 0, path: CALLBACK_PATH })

  const params = req.nextUrl.searchParams
  if (params.get("error")) return toLogin("denied")
  const code = params.get("code")
  if (!flow || !code || params.get("state") !== flow.state) return toLogin("expired")

  try {
    const ep = googleEndpoints()
    const res = await fetch(ep.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri(base),
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        code_verifier: String(flow.verifier),
      }).toString(),
      signal: AbortSignal.timeout(15_000),
    })
    const body = (await res.json().catch(() => null)) as { id_token?: string; error?: string } | null
    if (!res.ok || !body?.id_token) {
      await logError("Google sign-in", new Error(`token exchange failed: HTTP ${res.status} ${body?.error ?? ""}`.trim()))
      return toLogin("failed")
    }

    const check = await verifyIdToken(body.id_token, {
      keys: googleKeys(ep.jwksUrl),
      issuers: ep.issuers,
      clientId: cfg.clientId,
      nonce: String(flow.nonce),
    })
    if (!check.ok) {
      await logError("Google sign-in", new Error(`ID token rejected: ${check.reason}`))
      return toLogin("failed")
    }

    const staff = await prisma.technician.findMany({ select: { id: true, name: true, email: true, role: true, active: true, passwordHash: true } })
    const match = matchAccount(check.email, cfg.ownerEmail, staff)
    if (match.kind === "none") {
      await logAudit("auth.google_refused", "google", "google", "A Google account not set up in Moonlight tried to sign in")
      return toLogin("unknown")
    }
    if (match.kind === "owner") {
      await createSession()
      await logAudit("auth.login", "admin", "admin", "Admin (Google)")
    } else {
      if (!isRole(match.role)) return toLogin("unknown")
      // Moonlight only keeps sessions for staff accounts that have a password
      // (getCurrentUser); Google sign-in doesn't loosen that.
      if (!staff.find((s) => s.id === match.id)?.passwordHash) return toLogin("nopassword")
      await createSession({ uid: match.id, name: match.name, role: match.role })
      await logAudit("auth.login", "technician", match.id, `${match.name} (Google)`)
    }
    return NextResponse.redirect(new URL("/", base))
  } catch (err) {
    await logError("Google sign-in", err)
    return toLogin("failed")
  }
}
