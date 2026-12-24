import { test, expect } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { createHmac } from "node:crypto"
import path from "node:path"
import Database from "better-sqlite3"
import { BASE_URL, DB_PATH } from "./fixtures.mjs"
import { db } from "./helpers"

// The owner's "Getting set up" card, and the one-time PC Repair Tracker import,
// run here the same way as on the server: the script against the database, then undone.

const SAMPLE = path.resolve("e2e/fixtures/pcrt-sample.sql")
const MANAGER_ID = "e2e-setup-manager"
const run = (...args: string[]) =>
  JSON.parse(
    execFileSync(process.execPath, ["scripts/import-pcrt.mjs", ...args, `--db=${DB_PATH}`], {
      env: { ...process.env, TZ: "America/New_York" },
      stdio: ["ignore", "pipe", "pipe"],
    }).toString(),
  )
function write(sql: string, ...params: unknown[]) {
  const conn = new Database(DB_PATH, { fileMustExist: true })
  try { conn.prepare(sql).run(...params) } finally { conn.close() }
}
function count(sql: string, ...params: unknown[]) {
  const conn = db()
  try { return (conn.prepare(sql).get(...params) as { n: number }).n } finally { conn.close() }
}
function managerCookie() {
  const b = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url")
  const now = Math.floor(Date.now() / 1000)
  const h = b({ alg: "HS256" })
  const p = b({ uid: MANAGER_ID, name: "Mo Manager", role: "MANAGER", sv: 0, iat: now, exp: now + 600 })
  const sig = createHmac("sha256", "e2e-only-not-a-secret").update(`${h}.${p}`).digest("base64url")
  return { name: "bench_session", value: `${h}.${p}.${sig}`, url: BASE_URL }
}

test.describe.serial("setup checklist and PCRT import", () => {
  test.afterAll(() => {
    try { run("--undo", "--force") } catch { /* nothing left to undo */ }
    write(`DELETE FROM "Technician" WHERE "id" = ?`, MANAGER_ID)
    write(`DELETE FROM "Setting" WHERE "key" = 'setup_checklist_hidden'`)
  })

  test("the owner sees what's left to set up; Hide and Show work", async ({ page }) => {
    await page.goto("/")
    const card = page.getByTestId("setup-checklist")
    await expect(card).toContainText("Getting set up")
    await expect(card.getByTestId("setup-import")).toHaveAttribute("data-done", "false")
    await expect(card.getByTestId("setup-public")).toContainText("Customers can open their links")
    await card.getByRole("button", { name: "Hide" }).click()
    await expect(page.getByTestId("setup-checklist-hidden")).toContainText("Getting set up:")
    await page.reload()
    await page.getByTestId("setup-checklist-hidden").getByRole("button", { name: "Show" }).click()
    await expect(page.getByTestId("setup-checklist")).toBeVisible()
  })

  test("dry run changes nothing; apply imports; old customer and repair open; undo removes it all", async ({ page }) => {
    const before = count(`SELECT count(*) n FROM "Customer"`)
    const dry = run(SAMPLE)
    expect(dry.mode).toBe("dry-run")
    expect(dry.report).toMatchObject({ customersNew: 3, tickets: 5, devicePasswordsLeftOut: 2 })
    expect(count(`SELECT count(*) n FROM "Customer"`)).toBe(before)

    const applied = run(SAMPLE, "--apply")
    expect(applied.imported).toEqual({ customers: 3, devices: 4, tickets: 5, notes: 9 })
    expect(() => run(SAMPLE, "--apply")).toThrow() // only once
    expect(count(`SELECT count(*) n FROM "Customer" WHERE "id" LIKE 'pcrt-%' AND "smsOptIn" = 1`)).toBe(0)

    await page.goto("/customers/pcrt-c-101")
    await expect(page.getByText("Testy McTestface").first()).toBeVisible()
    await page.goto("/tickets/pcrt-t-1")
    await expect(page.getByText("Runs slow, pop-ups").first()).toBeVisible()
    await expect(page.getByText("Billed $114.99 on receipts #501, #502.", { exact: false })).toBeVisible()
    await expect(page.getByText("hunter2")).toHaveCount(0)

    await page.goto("/")
    await expect(page.getByTestId("setup-import")).toHaveAttribute("data-done", "true")

    const undone = run("--undo")
    expect(undone.removed).toEqual({ notes: 9, tickets: 5, devices: 4, customers: 3, marker: 1 })
    expect(count(`SELECT count(*) n FROM "Customer"`)).toBe(before)
    await page.goto("/")
    await expect(page.getByTestId("setup-import")).toHaveAttribute("data-done", "false")
  })

  test("undo refuses when real work was added to an imported customer", async () => {
    run(SAMPLE, "--apply")
    const now = new Date().toISOString()
    write(`INSERT INTO "Ticket" ("id","ticketCode","customerId","status","title","createdAt","updatedAt") VALUES ('e2e-later','TKT-LATER-00001','pcrt-c-101','INTAKE','New repair',?,?)`, now, now)
    expect(() => run("--undo")).toThrow(/refusing to undo/)
    write(`DELETE FROM "Ticket" WHERE "id" = 'e2e-later'`)
    expect(run("--undo").removed.customers).toBe(3)
  })

  test("a manager doesn't see the setup card", async ({ browser }) => {
    write(`INSERT INTO "Technician" ("id","name","email","passwordHash","role","active","sessionVersion","createdAt") VALUES (?,?,?,?, 'MANAGER', 1, 0, ?)`,
      MANAGER_ID, "Mo Manager", "mo@example.com", "not-a-real-hash", new Date().toISOString())
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } })
    await ctx.addCookies([managerCookie()])
    const page = await ctx.newPage()
    await page.goto("/")
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible()
    await expect(page.getByTestId("setup-checklist")).toHaveCount(0)
    await expect(page.getByTestId("setup-checklist-hidden")).toHaveCount(0)
    await ctx.close()
  })
})
