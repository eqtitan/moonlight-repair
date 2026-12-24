import { NextRequest, NextResponse } from "next/server"
import { normalizeCode, redeemCode, workbenchEnabled } from "@/lib/workbench"
import { rateLimitByIp } from "@/lib/rate-limit"
import { prisma } from "@/lib/prisma"

// POST { code } → { token, expiresAt, ticket }. Public route (the token is the auth).
// Guessing is bounded by the 10-minute life of a code, one use per code, and this limit.
export async function POST(req: NextRequest) {
  if (!(await workbenchEnabled())) return NextResponse.json({ error: "Not found" }, { status: 404 })

  const limit = await rateLimitByIp("workbench-pair", 10, 10 * 60 * 1000)
  if (!limit.ok) {
    return NextResponse.json({ error: "Too many attempts; wait and try again" }, { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } })
  }

  const body = await req.json().catch(() => null)
  const code = normalizeCode(body?.code)
  if (!code) return NextResponse.json({ error: "The code is 6 digits" }, { status: 400 })

  const redeemed = await redeemCode(code)
  if (!redeemed) return NextResponse.json({ error: "Code not valid (wrong, used or expired)" }, { status: 401 })

  await prisma.auditLog.create({
    data: { userId: "workbench", userName: "Workbench", action: "workbench.paired", entityType: "ticket", entityId: redeemed.ticket.ticketCode, detail: null },
  }).catch(() => undefined)

  return NextResponse.json({ token: redeemed.token, expiresAt: redeemed.tokenExpiresAt.toISOString(), ticket: redeemed.ticket })
}
