import { SignJWT, jwtVerify } from "jose"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { cache } from "react"
import { prisma } from "@/lib/prisma"
import bcrypt from "bcryptjs"
import { hasRole, isRole, sessionIsCurrent, type Role } from "@/lib/roles"

const COOKIE_NAME = "bench_session"
const SESSION_DURATION_DAYS = 30
// Only require Secure flag when the app is actually served over HTTPS.
// Self-hosted LAN deployments use http://, so Secure=true would silently
// drop the cookie in the browser and make auth impossible.
const SECURE_COOKIE = process.env.NEXTAUTH_URL?.startsWith("https://") ?? false
const ADMIN_SESSION_VERSION_KEY = "admin_session_version"

function getSecret() {
  const secret = process.env.JWT_SECRET
  if (!secret) throw new Error("JWT_SECRET env var is not set")
  return new TextEncoder().encode(secret)
}

export async function signToken(payload: Record<string, unknown>) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DURATION_DAYS}d`)
    .sign(getSecret())
}

export async function verifyToken(token: string) {
  try {
    const { payload } = await jwtVerify(token, getSecret())
    return payload
  } catch {
    return null
  }
}

/**
 * A short-lived signed value for one purpose (e.g. a Google sign-in attempt).
 * The purpose is checked on the way back, so it can never pass as a session.
 */
export async function signFlowToken(purpose: string, payload: Record<string, unknown>, maxAgeSec: number) {
  return new SignJWT({ ...payload, purpose })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${maxAgeSec}s`)
    .sign(getSecret())
}

export async function verifyFlowToken(purpose: string, token: string | undefined): Promise<Record<string, unknown> | null> {
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, getSecret())
    return payload.purpose === purpose ? (payload as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** Cookies are HTTPS-only when the staff address is https:// (see SECURE_COOKIE). */
export const SECURE_COOKIES = SECURE_COOKIE

export async function getSession() {
  const jar = await cookies()
  const token = jar.get(COOKIE_NAME)?.value
  if (!token) return null
  return verifyToken(token)
}

export type SessionUser = { uid: string; name: string; role: Role }

async function getAdminSessionVersion(): Promise<number> {
  const setting = await prisma.setting.findUnique({ where: { key: ADMIN_SESSION_VERSION_KEY } })
  return parseInt(setting?.value ?? "0") || 0
}

/** Invalidate every existing admin session (e.g. after a password change). */
export async function bumpAdminSessionVersion() {
  const next = String((await getAdminSessionVersion()) + 1)
  await prisma.setting.upsert({
    where: { key: ADMIN_SESSION_VERSION_KEY },
    update: { value: next },
    create: { key: ADMIN_SESSION_VERSION_KEY, value: next },
  })
}

/** Invalidate every existing session for one technician. */
export async function bumpTechnicianSessionVersion(techId: string) {
  await prisma.technician.update({ where: { id: techId }, data: { sessionVersion: { increment: 1 } } })
}

export async function createSession(user: SessionUser = { uid: "admin", name: "Admin", role: "ADMIN" }) {
  // Stamp the account's current session version into the token so a later
  // bump (password change, deactivation, role change) revokes it.
  const sv =
    user.uid === "admin"
      ? await getAdminSessionVersion()
      : ((await prisma.technician.findUnique({ where: { id: user.uid }, select: { sessionVersion: true } }))
          ?.sessionVersion ?? 0)
  const token = await signToken({ ...user, sv })
  const jar = await cookies()
  jar.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: SECURE_COOKIE,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * SESSION_DURATION_DAYS,
    path: "/",
  })
}

/**
 * The signed-in user, re-checked against the database on every request: the
 * edge proxy only proves the token was signed by us, not that the account
 * still exists, is active, or still has the role baked into the token.
 * Name and role always come from the database, never from the token.
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const session = await getSession()
  if (!session || typeof session.uid !== "string") return null

  if (session.uid === "admin") {
    if (!(await isSetupComplete())) return null
    if (!sessionIsCurrent(session.sv, await getAdminSessionVersion())) return null
    return { uid: "admin", name: "Admin", role: "ADMIN" }
  }

  const tech = await prisma.technician.findUnique({ where: { id: session.uid } })
  if (!tech || !tech.active || !tech.passwordHash || !isRole(tech.role)) return null
  if (!sessionIsCurrent(session.sv, tech.sessionVersion)) return null
  return { uid: tech.id, name: tech.name, role: tech.role }
})

/** Use at the top of every server action, admin page and private API route. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser()
  if (!user) redirect("/login")
  return user
}

/** Like requireUser, but also enforces a minimum role (ADMIN > MANAGER > TECH). */
export async function requireRole(minimum: Role): Promise<SessionUser> {
  const user = await requireUser()
  if (!hasRole(user.role, minimum)) throw new Error("Not authorized")
  return user
}

/** For pages: like requireRole, but sends an under-privileged user to the dashboard. */
export async function requirePageRole(minimum: Role): Promise<SessionUser> {
  const user = await requireUser()
  if (!hasRole(user.role, minimum)) redirect("/")
  return user
}

export async function destroySession() {
  const jar = await cookies()
  jar.delete(COOKIE_NAME)
}

export async function isSetupComplete() {
  const setting = await prisma.setting.findUnique({ where: { key: "admin_password_hash" } })
  return !!setting
}

export async function validatePassword(password: string) {
  const setting = await prisma.setting.findUnique({ where: { key: "admin_password_hash" } })
  if (!setting) return false
  return bcrypt.compare(password, setting.value)
}

export function hashPassword(password: string) {
  return bcrypt.hash(password, 12)
}

export async function setPassword(password: string) {
  const hash = await hashPassword(password)
  await prisma.setting.upsert({
    where: { key: "admin_password_hash" },
    update: { value: hash },
    create: { key: "admin_password_hash", value: hash },
  })
  await bumpAdminSessionVersion()
}

// Authenticate a technician by email + password. Returns a SessionUser or null.
export async function validateTechnician(email: string, password: string): Promise<SessionUser | null> {
  const tech = await prisma.technician.findUnique({ where: { email } })
  if (!tech || !tech.active || !tech.passwordHash || !isRole(tech.role)) return null
  const ok = await bcrypt.compare(password, tech.passwordHash)
  if (!ok) return null
  return { uid: tech.id, name: tech.name, role: tech.role }
}

// Setting a new password also signs the technician out everywhere.
export async function setTechnicianPassword(techId: string, password: string) {
  const hash = await bcrypt.hash(password, 12)
  await prisma.technician.update({
    where: { id: techId },
    data: { passwordHash: hash, sessionVersion: { increment: 1 } },
  })
}
