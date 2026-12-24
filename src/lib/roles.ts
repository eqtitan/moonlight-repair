// Pure role/session rules, kept free of Next/Prisma imports so they can be
// unit-tested directly. Enforcement lives in auth.ts (requireUser/requireRole).

export type Role = "ADMIN" | "MANAGER" | "TECH"

const RANK: Record<Role, number> = { TECH: 1, MANAGER: 2, ADMIN: 3 }

export function isRole(value: unknown): value is Role {
  return value === "ADMIN" || value === "MANAGER" || value === "TECH"
}

/** True when `role` is at least `minimum` (ADMIN > MANAGER > TECH). */
export function hasRole(role: string, minimum: Role): boolean {
  if (!isRole(role)) return false
  return RANK[role] >= RANK[minimum]
}

/**
 * Who may create/edit/disable/delete a technician account. Managers handle
 * day-to-day staff (TECH accounts) but only the owner (ADMIN) may create or
 * touch MANAGER accounts — otherwise a manager could mint more managers.
 */
export function canManageTechnician(actorRole: string, targetRole: string): boolean {
  if (actorRole === "ADMIN") return true
  return actorRole === "MANAGER" && targetRole === "TECH"
}

/**
 * A session token is current when its version matches the account's.
 * Tokens issued before versioning existed carry no `sv` and count as 0, so
 * deploying this doesn't log everyone out; the first bump revokes them.
 */
export function sessionIsCurrent(tokenVersion: unknown, accountVersion: number): boolean {
  const v = typeof tokenVersion === "number" ? tokenVersion : 0
  return v === accountVersion
}
