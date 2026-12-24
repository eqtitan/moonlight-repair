import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { getSettings } from "@/lib/settings"
import { signFlowToken, SECURE_COOKIES } from "@/lib/auth"
import { rateLimitByIp } from "@/lib/rate-limit"
import {
  GOOGLE_KEYS, FLOW_COOKIE, FLOW_MAX_AGE_SEC, CALLBACK_PATH,
  googleConfig, googleEndpoints, newFlow, authorizationUrl, redirectUri,
} from "@/lib/google-signin"

export const dynamic = "force-dynamic"

/** Step 1: send the browser to Google, remembering this attempt in a signed, short-lived cookie. */
export async function GET() {
  const cfg = googleConfig(await getSettings(Object.values(GOOGLE_KEYS)))
  if (!cfg.enabled) return new NextResponse("Not found", { status: 404 })

  const base = process.env.NEXTAUTH_URL ?? ""
  const rl = await rateLimitByIp("google-start", 20, 10 * 60 * 1000)
  if (!rl.ok) return NextResponse.redirect(new URL("/login?google=busy", base))

  const flow = newFlow()
  const jar = await cookies()
  jar.set(FLOW_COOKIE, await signFlowToken("google-signin", { state: flow.state, nonce: flow.nonce, verifier: flow.verifier }, FLOW_MAX_AGE_SEC), {
    httpOnly: true,
    secure: SECURE_COOKIES,
    // Google's redirect back is a top-level GET, which Lax cookies ride along on.
    sameSite: "lax",
    maxAge: FLOW_MAX_AGE_SEC,
    path: CALLBACK_PATH,
  })
  return NextResponse.redirect(
    authorizationUrl(googleEndpoints().authUrl, {
      clientId: cfg.clientId,
      redirectUri: redirectUri(base),
      state: flow.state,
      nonce: flow.nonce,
      challenge: flow.challenge,
    }),
  )
}
