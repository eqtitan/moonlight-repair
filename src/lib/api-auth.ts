import { NextResponse } from "next/server"
import { getCurrentUser, type SessionUser } from "@/lib/auth"
import { hasRole, type Role } from "@/lib/roles"

/**
 * Route-handler counterpart of requireUser/requireRole: returns the user, or
 * a JSON 401/403 response to send back (API callers want a status, not a
 * redirect to /login).
 *
 *   const auth = await apiAuth("MANAGER")
 *   if (auth instanceof NextResponse) return auth
 */
export async function apiAuth(minimum: Role = "TECH"): Promise<SessionUser | NextResponse> {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (!hasRole(user.role, minimum)) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  return user
}
