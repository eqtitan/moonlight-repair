"use server"

import { revalidatePath } from "next/cache"
import { cookies } from "next/headers"
import { prisma } from "@/lib/prisma"
import { getSettings, setSetting } from "@/lib/settings"
import { requireUser, signFlowToken, verifyFlowToken, SECURE_COOKIES } from "@/lib/auth"
import { googleEndpoints, googleKeys, newFlow, verifyIdToken } from "@/lib/google-signin"
import { decrypt, encrypt } from "@/lib/crypto"
import { logAudit } from "@/lib/audit"
import {
  GMAIL_KEYS, GMAIL_FLOW_COOKIE, GMAIL_FLOW_MAX_AGE_SEC, GMAIL_FLOW_PURPOSE, GMAIL_REDIRECT,
  gmailAuthUrl, gmailEndpoints, grantedSend, parsePastedAddress, requestToken, revokeGmail,
} from "@/lib/gmail"

const OWNER_ONLY = "Only the owner can connect Gmail."

async function client() {
  const s = await getSettings([GMAIL_KEYS.clientId, GMAIL_KEYS.clientSecret])
  return { clientId: (s[GMAIL_KEYS.clientId] ?? "").trim(), clientSecret: (s[GMAIL_KEYS.clientSecret] ?? "").trim() }
}

/** Step 1: the Google address to open, with this attempt remembered in a signed cookie. */
export async function startGmailConnectAction(): Promise<{ url: string } | { error: string }> {
  if ((await requireUser()).role !== "ADMIN") return { error: OWNER_ONLY }
  const { clientId, clientSecret } = await client()
  if (!clientId || !clientSecret) return { error: "Enter the client ID and secret above and save them first." }
  const flow = newFlow()
  const jar = await cookies()
  jar.set(GMAIL_FLOW_COOKIE, await signFlowToken(GMAIL_FLOW_PURPOSE, { state: flow.state, nonce: flow.nonce, verifier: flow.verifier }, GMAIL_FLOW_MAX_AGE_SEC), {
    httpOnly: true,
    secure: SECURE_COOKIES,
    sameSite: "strict",
    maxAge: GMAIL_FLOW_MAX_AGE_SEC,
    path: "/settings",
  })
  return { url: gmailAuthUrl(gmailEndpoints().authUrl, { clientId, state: flow.state, nonce: flow.nonce, verifier: flow.verifier }) }
}

/** Step 2: trade the pasted address for a lasting permission to send. */
export async function finishGmailConnectAction(pasted: string): Promise<{ success: true; address: string } | { error: string }> {
  if ((await requireUser()).role !== "ADMIN") return { error: OWNER_ONLY }
  const jar = await cookies()
  const flow = await verifyFlowToken(GMAIL_FLOW_PURPOSE, jar.get(GMAIL_FLOW_COOKIE)?.value)
  if (!flow) return { error: "That took too long. Press Connect Gmail and start again." }
  const p = parsePastedAddress(String(pasted ?? ""), String(flow.state ?? ""))
  if (!p.ok) return { error: p.error }
  // Google's code works once, so this attempt is used up whatever happens next.
  jar.set(GMAIL_FLOW_COOKIE, "", { maxAge: 0, path: "/settings" })

  const { clientId, clientSecret } = await client()
  const r = await requestToken({
    grant_type: "authorization_code",
    code: p.code,
    redirect_uri: GMAIL_REDIRECT,
    client_id: clientId,
    client_secret: clientSecret,
    code_verifier: String(flow.verifier),
  })
  if (!r.ok) {
    await logAudit("settings.gmail_connect", "setting", "gmail", `failed: ${r.error}`)
    return { error: r.error }
  }
  const { refresh_token, id_token, scope } = r.body
  // Cancelling one permission can cancel them all for that account at Google, so
  // a failed "Connect again" must leave the working connection alone.
  const working = !!(await getSettings([GMAIL_KEYS.refreshToken]))[GMAIL_KEYS.refreshToken]
  if (!grantedSend(scope)) {
    if (refresh_token && !working) await revokeGmail(refresh_token)
    return { error: "Google connected without permission to send email. Try again and tick “Send email on your behalf”." }
  }
  if (!refresh_token || !id_token) return { error: "Google's answer was incomplete. Press Connect Gmail to try again." }

  const ep = googleEndpoints()
  const id = await verifyIdToken(id_token, { keys: googleKeys(ep.jwksUrl), issuers: ep.issuers, clientId, nonce: String(flow.nonce) })
  if (!id.ok) {
    if (!working) await revokeGmail(refresh_token)
    return { error: `Couldn't confirm which Google account this is (${id.reason}). Try again.` }
  }

  await setSetting(GMAIL_KEYS.refreshToken, encrypt(refresh_token))
  await setSetting(GMAIL_KEYS.address, id.email)
  await logAudit("settings.gmail_connect", "setting", "gmail", `connected ${id.email}`)
  revalidatePath("/settings")
  return { success: true, address: id.email }
}

/** Forget the permission here and cancel it at Google. */
export async function disconnectGmailAction(): Promise<{ success: true; revoked: boolean } | { error: string }> {
  if ((await requireUser()).role !== "ADMIN") return { error: OWNER_ONLY }
  const s = await getSettings([GMAIL_KEYS.refreshToken, GMAIL_KEYS.address])
  const token = s[GMAIL_KEYS.refreshToken] ? decrypt(s[GMAIL_KEYS.refreshToken]) : ""
  await prisma.setting.deleteMany({ where: { key: { in: [GMAIL_KEYS.refreshToken, GMAIL_KEYS.address] } } })
  const revoked = token ? await revokeGmail(token) : false
  await logAudit("settings.gmail_disconnect", "setting", "gmail", `disconnected ${s[GMAIL_KEYS.address] ?? ""}${revoked ? "" : " (Google could not be told)"}`.trim())
  revalidatePath("/settings")
  return { success: true, revoked }
}
