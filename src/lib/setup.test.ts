// First-run setup through the real server action, against a freshly migrated
// throwaway database. Only the request-bound pieces (cookies, redirect) are faked.
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest"
import { execFileSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import os from "node:os"
import path from "node:path"

const cookie = vi.hoisted(() => ({ set: vi.fn() }))
vi.mock("next/headers", () => ({ cookies: async () => cookie }))
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect:${to}`) } }))

const dir = mkdtempSync(path.join(os.tmpdir(), "moonlight-setup-"))
const saved = { db: process.env.DATABASE_URL, jwt: process.env.JWT_SECRET, tz: process.env.TZ }
let setupAction: (fd: FormData) => Promise<{ error: string } | undefined>
let prisma: typeof import("./prisma").prisma

const good = { businessName: "Acme Repair", password: "first-password", confirm: "first-password", taxRate: "8.375", timeZone: "America/Denver" }
const form = (fields: Partial<typeof good> = {}) => {
  const fd = new FormData()
  for (const [key, value] of Object.entries({ ...good, ...fields })) fd.set(key, value)
  return fd
}
const settings = async () => Object.fromEntries((await prisma.setting.findMany()).map((r) => [r.key, r.value]))

beforeAll(async () => {
  process.env.DATABASE_URL = `file:${path.join(dir, "setup.db")}`
  process.env.JWT_SECRET = "unit-test-only-not-a-secret"
  execFileSync(process.execPath, ["migrate.js"], { env: { ...process.env }, stdio: "ignore" })
  setupAction = (await import("../app/(auth)/setup/actions")).setupAction
  prisma = (await import("./prisma")).prisma
})

afterAll(async () => {
  await prisma.$disconnect()
  rmSync(dir, { recursive: true, force: true })
  for (const [name, value] of [["DATABASE_URL", saved.db], ["JWT_SECRET", saved.jwt], ["TZ", saved.tz]] as const) {
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
  }
})

beforeEach(async () => {
  await prisma.setting.deleteMany({ where: { key: { in: ["admin_password_hash", "admin_session_version", "business_name", "time_zone"] } } })
  cookie.set.mockClear()
})

describe("first-run setup", () => {
  it.each([
    [{ businessName: "  " }, /Business name/],
    [{ password: "short", confirm: "short" }, /8 characters/],
    [{ confirm: "different-password" }, /do not match/],
    [{ taxRate: "" }, /tax rate/],
    [{ taxRate: "101" }, /tax rate/],
    [{ taxRate: "-1" }, /tax rate/],
    [{ taxRate: "abc" }, /tax rate/],
    [{ timeZone: "" }, /time zone/],
    [{ timeZone: "Mars/Olympus" }, /time zone/],
  ])("refuses %o and writes nothing", async (fields, message) => {
    const before = await settings()
    expect((await setupAction(form(fields)))?.error).toMatch(message)
    expect(await settings()).toEqual(before)
    expect(cookie.set).not.toHaveBeenCalled()
  })

  it("saves the shop, replaces the seeded terms and signs in", async () => {
    await expect(setupAction(form({ taxRate: "0" }))).rejects.toThrow("redirect:/")
    const after = await settings()
    expect(after).toMatchObject({ business_name: "Acme Repair", tax_rate_default: "0", time_zone: "America/Denver", admin_session_version: "1" })
    expect(after.admin_password_hash).toMatch(/^\$2/)
    expect(after.intake_terms).toContain("REPAIR AUTHORIZATION")
    expect(after.intake_terms).toContain("as permitted by applicable law")
    expect(process.env.TZ).toBe("America/Denver")
    expect(cookie.set).toHaveBeenCalledTimes(1)
  })

  it("lets only one of two simultaneous submissions win; the other writes nothing", async () => {
    const outcomes = await Promise.all(
      [form(), form({ businessName: "Second Shop", taxRate: "5", timeZone: "Asia/Tokyo" })]
        .map((fd) => setupAction(fd).then((r) => r!.error, (e: Error) => e.message)),
    )
    expect(outcomes.filter((o) => o === "redirect:/")).toHaveLength(1)
    expect(outcomes.filter((o) => /already finished/.test(o))).toHaveLength(1)
    const winner = outcomes[0] === "redirect:/"
      ? { business_name: "Acme Repair", tax_rate_default: "8.375", time_zone: "America/Denver" }
      : { business_name: "Second Shop", tax_rate_default: "5", time_zone: "Asia/Tokyo" }
    expect(await settings()).toMatchObject({ ...winner, admin_session_version: "1" })
    expect(process.env.TZ).toBe(winner.time_zone)
    expect(cookie.set).toHaveBeenCalledTimes(1)
  })

  it("does nothing once set up", async () => {
    await expect(setupAction(form())).rejects.toThrow("redirect:/")
    const before = await settings()
    await expect(setupAction(form({ businessName: "Intruder" }))).rejects.toThrow("redirect:/")
    expect(await settings()).toEqual(before)
  })
})
