import { prisma } from "@/lib/prisma"
import { getCurrentUser } from "@/lib/auth"

/**
 * Record an audit-trail entry attributed to the current session user.
 * Failures are swallowed — auditing must never break the underlying action.
 */
export async function logAudit(
  action: string,
  entityType: string,
  entityId: string,
  detail?: string
) {
  try {
    const user = await getCurrentUser()
    await prisma.auditLog.create({
      data: {
        userId: user?.uid ?? "system",
        userName: user?.name ?? "System",
        action,
        entityType,
        entityId,
        detail: detail ?? null,
      },
    })
  } catch (err) {
    console.error("Audit log error:", err)
  }
}
