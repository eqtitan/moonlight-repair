"use server"

import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { requireRole, requireUser } from "@/lib/auth"
import { logAudit } from "@/lib/audit"
import { setSetting } from "@/lib/settings"
import { startPairing, WORKBENCH_ENABLED_KEY, workbenchEnabled } from "@/lib/workbench"

/** "Start Workbench session" on a ticket: a 6-digit code the tech types into Workbench. */
export async function startWorkbenchSessionAction(ticketId: string) {
  const user = await requireUser()
  if (!(await workbenchEnabled())) return { error: "The Workbench connection is off (Settings → Integrations)" }
  const ticket = await prisma.ticket.findUnique({ where: { id: ticketId }, select: { status: true } })
  if (!ticket) return { error: "Ticket not found" }
  if (ticket.status === "CLOSED" || ticket.status === "CANCELLED") return { error: "This ticket is closed" }
  const { code, expiresAt } = await startPairing(ticketId, user.name)
  await logAudit("workbench.code", "ticket", ticketId)
  return { code, expiresAt: expiresAt.toISOString() }
}

/** Owner switch for the whole integration. Off: every /api/workbench endpoint answers 404. */
export async function setWorkbenchEnabledAction(on: boolean) {
  await requireRole("ADMIN")
  await setSetting(WORKBENCH_ENABLED_KEY, on ? "true" : "false")
  if (!on) {
    // Turning it off also ends every live code and token at once.
    await prisma.workbenchPairing.updateMany({ where: { revokedAt: null }, data: { revokedAt: new Date() } })
  }
  await logAudit("workbench.enabled", "setting", WORKBENCH_ENABLED_KEY, on ? "on" : "off")
  revalidatePath("/settings")
  return { success: true }
}
