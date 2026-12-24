import { test, expect, type Page } from "@playwright/test"
import { spawn, execFileSync, type ChildProcess } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import Database from "better-sqlite3"

// A brand-new install: a migrated but unseeded database, its own server (so it
// can be restarted), and a shop in a zone that is neither the server's nor US
// Eastern. Run with playwright.fresh.config.ts.

const PORT = 3110
const BASE_URL = `http://localhost:${PORT}`
const DB_PATH = path.resolve("e2e/.tmp/fresh.db")
const ZONE = "Asia/Tokyo"
const PASSWORD = "fresh-owner-password-not-real"
const env = {
  ...process.env,
  DATABASE_URL: `file:${DB_PATH}`,
  JWT_SECRET: "e2e-only-not-a-secret",
  NEXTAUTH_URL: BASE_URL,
  CRON_SECRET: "e2e-only",
  UPLOADS_DIR: "e2e/.tmp/fresh-uploads",
  TZ: "UTC",
}

let server: ChildProcess | null = null
const up = () => fetch(`${BASE_URL}/api/version`).then((r) => r.ok, () => false)

async function startServer() {
  expect(await up(), `something is already listening on port ${PORT}`).toBe(false)
  // Requires `npm run build` first.
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { env, stdio: "inherit" })
  await expect.poll(up, { timeout: 60_000 }).toBe(true)
}

async function stopServer() {
  const child = server
  server = null
  if (!child || child.exitCode !== null) return
  const exited = new Promise((resolve) => child.once("exit", resolve))
  child.kill()
  await exited
  await expect.poll(up).toBe(false)
}

function query<T>(run: (db: Database.Database) => T): T {
  const db = new Database(DB_PATH, { fileMustExist: true })
  try { return run(db) } finally { db.close() }
}
const setting = (key: string) =>
  query((db) => (db.prepare(`SELECT "value" FROM "Setting" WHERE "key" = ?`).get(key) as { value: string } | undefined)?.value)

test.beforeAll(async () => {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true })
  for (const f of [DB_PATH, `${DB_PATH}-wal`, `${DB_PATH}-shm`]) fs.rmSync(f, { force: true })
  execFileSync(process.execPath, ["migrate.js"], { env, stdio: "inherit" })
  await startServer()
})
test.afterAll(stopServer)

// 03:30 UTC is 12:30 PM in Tokyo, 10:30 PM the day before in US Eastern.
const SHOP_TIME = /Jan 15, 2026,? (at )?12:30\sPM/

async function expectShopTimeOnAuditLog(page: Page) {
  await page.goto(`${BASE_URL}/audit`)
  await expect(page.getByRole("row", { name: /fresh\.zone/ })).toContainText(SHOP_TIME)
}

test("setup asks for tax and zone, and both take effect and survive a restart", async ({ page }) => {
  await test.step("setup shows the new fields", async () => {
    await page.goto(`${BASE_URL}/setup`)
    await expect(page.getByLabel("Sales tax rate (%)")).toHaveValue("")
    await expect(page.getByLabel("Time zone")).toHaveValue(ZONE) // the browser's
    await page.getByLabel("Business name").fill("Fresh Repair Co")
    await page.getByLabel("Admin password").fill(PASSWORD)
    await page.getByLabel("Confirm password").fill(PASSWORD)
    await page.getByLabel("Sales tax rate (%)").fill("8.375")
    await page.getByRole("button", { name: "Create account" }).click()
    await expect(page).toHaveURL(`${BASE_URL}/`)
    expect(setting("tax_rate_default")).toBe("8.375")
    expect(setting("time_zone")).toBe(ZONE)
  })

  query((db) => {
    const at = "2026-01-15T03:30:00.000+00:00"
    db.prepare(`INSERT INTO "Customer"("id","name","phone","createdAt") VALUES ('fresh-c','Casey Fresh','(212) 555-0142',?)`).run(at)
    db.prepare(`INSERT INTO "Ticket"("id","ticketCode","customerId","status","title","createdAt","updatedAt") VALUES ('fresh-t','TKT-FRESH-00001','fresh-c','INTAKE','No power',?,?)`).run(at, at)
    db.prepare(`INSERT INTO "AuditLog"("id","userId","userName","action","entityType","entityId","createdAt") VALUES ('fresh-a','admin','Admin','fresh.zone','ticket','fresh-t',?)`).run(at)
  })

  await test.step("the intake terms are generic", async () => {
    await page.goto(`${BASE_URL}/authorization/fresh-t`)
    await expect(page.locator(".terms")).toContainText("REPAIR AUTHORIZATION & TERMS")
    await expect(page.locator(".terms")).toContainText("as permitted by applicable law")
  })

  await test.step("an invoice uses 8.375% tax and can be paid", async () => {
    await page.goto(`${BASE_URL}/invoices/new?ticketId=fresh-t`)
    await expect(page.locator('[name="taxRate"]')).toHaveValue("8.375")
    await page.locator('[name="laborCost"]').fill("80")
    await page.getByRole("button", { name: "Create Invoice" }).click()
    await expect(page).toHaveURL(/\/invoices\/(?!new)[^/?]+$/)
    await expect(page.getByText("Tax (8.375%)")).toBeVisible()
    const invoice = query((db) => db.prepare(`SELECT "taxRate","taxAmount","total" FROM "Invoice" WHERE "ticketId" = 'fresh-t'`).get())
    expect(invoice).toEqual({ taxRate: 8.375, taxAmount: 6.7, total: 86.7 })
    await page.getByRole("button", { name: "Mark Paid" }).click()
    await page.getByRole("button", { name: "Confirm Paid" }).click()
    await expect(page.getByText("PAID", { exact: true })).toBeVisible()
    await page.reload()
    await expect(page.getByText("PAID", { exact: true })).toBeVisible()
  })

  await test.step("the zone applies now", () => expectShopTimeOnAuditLog(page))

  await test.step("and after a restart", async () => {
    await stopServer()
    await startServer()
    await expectShopTimeOnAuditLog(page)
  })

  await test.step("Settings shows it; blank goes back to the server's zone", async () => {
    await page.goto(`${BASE_URL}/settings`)
    await page.getByRole("button", { name: "Integrations" }).click()
    await expect(page.getByLabel("Time zone")).toHaveValue(ZONE)
    await page.getByLabel("Time zone").selectOption({ label: "Use the server's time zone (UTC)" })
    await page.getByRole("button", { name: "Save changes" }).click()
    await expect(page.getByText("Saved successfully")).toBeVisible()
    await page.goto(`${BASE_URL}/audit`)
    await expect(page.getByRole("row", { name: /fresh\.zone/ })).toContainText(/Jan 15, 2026,? (at )?3:30\sAM/)
  })
})
