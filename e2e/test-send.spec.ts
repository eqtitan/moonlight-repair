import { test, expect } from "@playwright/test"
import { createHmac } from "node:crypto"
import Database from "better-sqlite3"
import { BASE_URL, DB_PATH } from "./fixtures.mjs"
import { db } from "./helpers"

// Settings → Integrations "Send test" buttons: the owner sees the provider's
// real answer; managers don't get the buttons. CI can't reach real SMTP or
// Twilio, so a refused connection stands in for a provider error.

const SMTP_KEYS = ["smtp_host", "smtp_port", "smtp_user", "smtp_pass", "smtp_from"]
const SMTP_PASS = "e2e-smtp-pass-not-real"
const MANAGER_ID = "e2e-test-send-manager"

function write(sql: string, ...params: unknown[]) {
  const conn = new Database(DB_PATH, { fileMustExist: true })
  try { conn.prepare(sql).run(...params) } finally { conn.close() }
}
function setSetting(key: string, value: string) {
  write(`INSERT INTO "Setting" ("key", "value") VALUES (?, ?) ON CONFLICT("key") DO UPDATE SET "value" = excluded."value"`, key, value)
}

/** A session cookie for a manager account, signed like auth.ts signs one. */
function managerCookie() {
  const b = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url")
  const now = Math.floor(Date.now() / 1000)
  const h = b({ alg: "HS256" })
  const p = b({ uid: MANAGER_ID, name: "Mia Manager", role: "MANAGER", sv: 0, iat: now, exp: now + 600 })
  // Matches JWT_SECRET in playwright.config.ts's webServer env.
  const sig = createHmac("sha256", "e2e-only-not-a-secret").update(`${h}.${p}`).digest("base64url")
  return { name: "bench_session", value: `${h}.${p}.${sig}`, url: BASE_URL }
}

test.describe.serial("send test email / text", () => {
  test.afterAll(() => {
    for (const k of SMTP_KEYS) write(`DELETE FROM "Setting" WHERE "key" = ?`, k)
    write(`DELETE FROM "Technician" WHERE "id" = ?`, MANAGER_ID)
  })

  test("owner: unset, bad address, refused connection, and the 10-second limit", async ({ page }) => {
    await page.goto("/settings")
    await page.getByRole("button", { name: "Integrations", exact: true }).click()

    // Links still point at the shop-network address in e2e.
    await expect(page.getByTestId("customer-links")).toContainText(`${BASE_URL} (shop network only)`)

    // Texting isn't set up: said plainly, nothing sent.
    const sms = page.getByTestId("test-send-sms")
    await sms.getByLabel("Text a test to").fill("(212) 555-0100")
    await sms.getByRole("button", { name: "Send test text" }).click()
    await expect(sms.getByRole("status")).toHaveText(/Texting isn't set up yet/)

    // A typo is caught before anything is tried.
    const email = page.getByTestId("test-send-email")
    await email.getByLabel("Send a test to").fill("not-an-address")
    await email.getByRole("button", { name: "Send test email" }).click()
    await expect(email.getByRole("status")).toHaveText("Enter an email address to send the test to.")

    // Saved settings pointing at a port nothing listens on: the real reason comes back.
    setSetting("smtp_host", "127.0.0.1")
    setSetting("smtp_port", "1")
    setSetting("smtp_user", "e2e@example.com")
    setSetting("smtp_pass", SMTP_PASS)
    await page.reload()
    await page.getByRole("button", { name: "Integrations", exact: true }).click()
    await expect(email.getByText("Uses the saved settings")).toBeVisible()
    await email.getByLabel("Send a test to").fill("owner@example.com")
    await email.getByRole("button", { name: "Send test email" }).click()
    await expect(email.getByRole("status")).toContainText("connection refused", { timeout: 20_000 })
    await expect(email.getByRole("status")).not.toContainText(SMTP_PASS)

    // A second try straight away is held back.
    await email.getByRole("button", { name: "Send test email" }).click()
    await expect(email.getByRole("status")).toHaveText(/Wait \d+ seconds before sending another test\./)

    // Audited: recipient and outcome, never the password.
    const conn = db()
    const rows = conn.prepare(`SELECT "action", "entityId", "detail" FROM "AuditLog" WHERE "action" LIKE 'settings.test_%' ORDER BY "createdAt"`).all() as { action: string; entityId: string; detail: string }[]
    conn.close()
    expect(rows.map((r) => r.action)).toEqual(["settings.test_sms", "settings.test_email"])
    expect(rows[0].detail).toMatch(/^failed to \+12125550100: Texting isn't set up yet/)
    expect(rows[1].detail).toMatch(/^failed to owner@example\.com: .*connection refused/)
    expect(rows.some((r) => r.detail.includes(SMTP_PASS))).toBe(false)
  })

  test("a manager gets no send-test buttons", async ({ browser }) => {
    write(
      `INSERT INTO "Technician" ("id", "name", "email", "passwordHash", "role", "active", "sessionVersion", "createdAt") VALUES (?, ?, ?, ?, 'MANAGER', 1, 0, ?)`,
      MANAGER_ID, "Mia Manager", "mia@example.com", "not-a-real-hash", new Date().toISOString(),
    )
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } })
    await ctx.addCookies([managerCookie()])
    const page = await ctx.newPage()
    await page.goto("/settings")
    await page.getByRole("button", { name: "Integrations", exact: true }).click()
    await expect(page.getByText("can only be changed by the owner login")).toBeVisible()
    await expect(page.getByTestId("test-send-email")).toHaveCount(0)
    await expect(page.getByTestId("test-send-sms")).toHaveCount(0)
    await ctx.close()
  })
})
