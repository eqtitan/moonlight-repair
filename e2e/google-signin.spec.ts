import { test, expect, type Browser, type Page } from "@playwright/test"
import bcrypt from "bcryptjs"
import Database from "better-sqlite3"
import { DB_PATH, OWNER_PASSWORD, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_URL } from "./fixtures.mjs"
import { db } from "./helpers"

// "Sign in with Google" against a stand-in Google (e2e/fake-google.mjs) that
// speaks the same OpenID Connect flow: only emails Moonlight already knows get in.

const OWNER_EMAIL = "owner@example.test"
const MIA = { id: "e2e-g-mia", name: "Mia Google", email: "mia@shop.test", password: "mia-pass-not-real" }
const NOPASS = { id: "e2e-g-nopass", name: "No Pass", email: "nopass@shop.test" }

function write(sql: string, ...params: unknown[]) {
  const conn = new Database(DB_PATH, { fileMustExist: true })
  try { conn.prepare(sql).run(...params) } finally { conn.close() }
}
const set = (key: string, value: string) =>
  write(`INSERT INTO "Setting" ("key","value") VALUES (?, ?) ON CONFLICT("key") DO UPDATE SET "value" = excluded."value"`, key, value)
const KEYS = ["google_signin_enabled", "google_client_id", "google_client_secret", "google_owner_email", "google_require_for_staff"]

async function fresh(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  return ctx.newPage()
}

/** Click "Sign in with Google", pick an account on the stand-in Google page. */
async function googleSignIn(page: Page, email: string, opts: { unverified?: boolean; cancel?: boolean } = {}) {
  await page.goto("/login")
  await page.getByRole("link", { name: "Sign in with Google" }).click()
  await expect(page).toHaveURL(new RegExp(`^${GOOGLE_URL}/auth\\?`))
  const u = new URL(page.url())
  expect(u.searchParams.get("client_id")).toBe(GOOGLE_CLIENT_ID)
  expect(u.searchParams.get("scope")).toBe("openid email")
  await page.getByLabel("Google email").fill(email)
  if (opts.unverified) await page.getByLabel("Email not verified").check()
  await page.getByRole("button", { name: opts.cancel ? "Cancel" : "Continue" }).click()
}

test.describe.serial("Sign in with Google", () => {
  test.beforeAll(async () => {
    set("google_signin_enabled", "true")
    set("google_client_id", GOOGLE_CLIENT_ID)
    set("google_client_secret", GOOGLE_CLIENT_SECRET)
    set("google_owner_email", OWNER_EMAIL)
    set("google_require_for_staff", "false")
    const now = new Date().toISOString()
    write(`INSERT INTO "Technician" ("id","name","email","passwordHash","role","active","sessionVersion","createdAt") VALUES (?,?,?,?, 'MANAGER', 1, 0, ?)`,
      MIA.id, MIA.name, MIA.email, await bcrypt.hash(MIA.password, 4), now)
    write(`INSERT INTO "Technician" ("id","name","email","passwordHash","role","active","sessionVersion","createdAt") VALUES (?,?,?,NULL, 'TECH', 1, 0, ?)`,
      NOPASS.id, NOPASS.name, NOPASS.email, now)
  })
  test.afterAll(() => {
    for (const k of KEYS) write(`DELETE FROM "Setting" WHERE "key" = ?`, k)
    write(`DELETE FROM "Technician" WHERE "id" IN (?, ?)`, MIA.id, NOPASS.id)
  })

  test("a staff member signs in with Google, as themselves and with their role", async ({ browser }) => {
    const page = await fresh(browser)
    await googleSignIn(page, "Mia@Shop.test")
    await expect(page).toHaveURL(/localhost:3100\/$/)
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible()
    await expect(page.getByTestId("setup-checklist")).toHaveCount(0) // a manager, not the owner
    const conn = db()
    const row = conn.prepare(`SELECT "detail" FROM "AuditLog" WHERE "action" = 'auth.login' ORDER BY "createdAt" DESC LIMIT 1`).get() as { detail: string }
    conn.close()
    expect(row.detail).toBe("Mia Google (Google)")
    await page.context().close()
  })

  test("the owner's Google email signs in as the owner", async ({ browser }) => {
    const page = await fresh(browser)
    await googleSignIn(page, OWNER_EMAIL)
    await expect(page.getByTestId("setup-checklist").or(page.getByTestId("setup-checklist-hidden"))).toBeVisible()
    await page.context().close()
  })

  test("anyone else is turned away, and nothing is created", async ({ browser }) => {
    const before = (() => { const c = db(); const n = (c.prepare(`SELECT count(*) n FROM "Technician"`).get() as { n: number }).n; c.close(); return n })()
    const page = await fresh(browser)
    await googleSignIn(page, "stranger@gmail.test")
    await expect(page).toHaveURL(/\/login\?google=unknown$/)
    await expect(page.getByText("This Google account isn't set up in Moonlight.")).toBeVisible()
    const c = db(); expect((c.prepare(`SELECT count(*) n FROM "Technician"`).get() as { n: number }).n).toBe(before); c.close()
    await page.context().close()
  })

  test("unverified email, cancel, and a staff account without a password", async ({ browser }) => {
    const page = await fresh(browser)
    await googleSignIn(page, MIA.email, { unverified: true })
    await expect(page.getByText("Google sign-in didn't work.")).toBeVisible()
    await googleSignIn(page, MIA.email, { cancel: true })
    await expect(page.getByText("Google sign-in was cancelled.")).toBeVisible()
    await googleSignIn(page, NOPASS.email)
    await expect(page.getByText("needs a password set before it can use Google sign-in")).toBeVisible()
    await page.context().close()
  })

  test("a replayed or forged callback is refused", async ({ browser }) => {
    const page = await fresh(browser)
    await page.goto("/api/auth/google/callback?code=made-up&state=made-up")
    await expect(page).toHaveURL(/\/login\?google=expired$/)
    await expect(page.getByText("That sign-in took too long or was already used.")).toBeVisible()
    await page.context().close()
  })

  test("'staff must use Google' stops staff passwords, never the owner's", async ({ browser }) => {
    set("google_require_for_staff", "true")
    const page = await fresh(browser)
    await page.goto("/login")
    await page.locator('input[name="email"]').fill(MIA.email)
    await page.locator('input[name="password"]').fill(MIA.password)
    await page.getByRole("button", { name: /sign in/i }).click()
    await expect(page.getByText("Staff sign in with Google here.")).toBeVisible()
    await page.locator('input[name="email"]').fill("")
    await page.locator('input[name="password"]').fill(OWNER_PASSWORD)
    await page.getByRole("button", { name: /sign in/i }).click()
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible()
    set("google_require_for_staff", "false")
    await page.context().close()
  })

  test("switched off: no button, and the Google addresses answer 404", async ({ browser, request }) => {
    set("google_signin_enabled", "false")
    const page = await fresh(browser)
    await page.goto("/login")
    await expect(page.getByRole("link", { name: "Sign in with Google" })).toHaveCount(0)
    expect((await request.get("/api/auth/google/start", { maxRedirects: 0 })).status()).toBe(404)
    expect((await request.get("/api/auth/google/callback?code=x&state=y", { maxRedirects: 0 })).status()).toBe(404)
    await page.context().close()
  })

  test("the owner sees the Google sign-in card; the secret is never sent to the browser", async ({ page }) => {
    await page.goto("/settings")
    await page.getByRole("button", { name: "Integrations", exact: true }).click()
    await expect(page.getByText("Google sign-in (staff)")).toBeVisible()
    await expect(page.getByLabel("Google sign-in")).toBeVisible()
    expect(await page.content()).not.toContain(GOOGLE_CLIENT_SECRET)
  })
})
