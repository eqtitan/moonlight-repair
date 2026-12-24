import { test, expect, type Page } from "@playwright/test"
import Database from "better-sqlite3"
import { DB_PATH, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_URL, SHOP } from "./fixtures.mjs"
import { db } from "./helpers"

// "Connect Gmail" against the stand-in Google: the owner approves sending,
// pastes the address of the page that doesn't load, and email goes out
// through the Gmail API. Runs before test-send.spec.ts, which needs email unset.

const SHOP_GMAIL = "shop@gmail.test"
type Sent = { sent: { from: string; raw: string }[]; connections: number }

function setting(key: string): string | undefined {
  const c = db()
  try { return (c.prepare(`SELECT "value" v FROM "Setting" WHERE "key" = ?`).get(key) as { v: string } | undefined)?.v } finally { c.close() }
}

async function openIntegrations(page: Page) {
  await page.goto("/settings")
  await page.getByRole("button", { name: "Integrations", exact: true }).click()
}

/** Approve on the stand-in Google page; returns the address of the page that can't load. */
async function approve(page: Page, opts: { nosend?: boolean } = {}): Promise<string> {
  const popup = page.waitForEvent("popup")
  await page.getByRole("link", { name: /Google.s sign-in page/ }).click()
  const google = await popup
  await google.getByLabel("Google email").fill(SHOP_GMAIL)
  if (opts.nosend) await google.getByLabel("Refuse sending").check()
  const back = google.waitForRequest((r) => r.url().startsWith("http://127.0.0.1:8976/"))
  await google.getByRole("button", { name: "Continue" }).click()
  const url = (await back).url()
  await google.close()
  return url
}

test.describe.serial("Connect Gmail", () => {
  test.afterAll(() => {
    const c = new Database(DB_PATH, { fileMustExist: true })
    try {
      c.prepare(`DELETE FROM "Setting" WHERE "key" LIKE 'gmail_%'`).run()
      // Leave the audit log as test-send.spec.ts expects it.
      c.prepare(`DELETE FROM "AuditLog" WHERE "action" = 'settings.test_email'`).run()
    } finally { c.close() }
  })

  test("the owner connects, sends and disconnects", async ({ page, request }) => {
    await openIntegrations(page)
    const card = page.getByTestId("gmail-connect")
    await expect(card.getByRole("button", { name: "Connect Gmail" })).toBeDisabled()

    await page.locator('input[name="gmail_client_id"]').fill(GOOGLE_CLIENT_ID)
    await page.locator('input[name="gmail_client_secret"]').fill(GOOGLE_CLIENT_SECRET)
    await page.locator('input[name="gmail_client_secret"]').press("Enter")
    await expect(page.getByText("Saved successfully")).toBeVisible()

    // Sending refused on Google's page: nothing is kept.
    await card.getByRole("button", { name: "Connect Gmail" }).click()
    const refused = await approve(page, { nosend: true })
    await card.getByLabel("Paste the address here:").fill(refused)
    await card.getByRole("button", { name: "Finish" }).click()
    await expect(card.getByRole("status")).toContainText("without permission to send")
    expect(setting("gmail_refresh_token")).toBeUndefined()

    // An address from an earlier try is refused, then the right one works.
    await card.getByRole("button", { name: "Cancel" }).click()
    await card.getByRole("button", { name: "Connect Gmail" }).click()
    const good = await approve(page)
    await card.getByLabel("Paste the address here:").fill(refused)
    await card.getByRole("button", { name: "Finish" }).click()
    await expect(card.getByRole("status")).toContainText("earlier try")
    await card.getByLabel("Paste the address here:").fill(good)
    await card.getByRole("button", { name: "Finish" }).click()
    await expect(card.getByRole("status")).toHaveText(`Connected. Email now goes out from ${SHOP_GMAIL}.`)

    // Encrypted in the database, and neither secret reaches the browser.
    expect(setting("gmail_refresh_token")).toMatch(/^v1:/)
    await openIntegrations(page)
    await expect(card.getByText(`Connected as ${SHOP_GMAIL}`)).toBeVisible()
    const html = await (await request.get("/settings")).text()
    expect(html).not.toContain(GOOGLE_CLIENT_SECRET)
    expect(html).not.toContain(setting("gmail_refresh_token")!)

    const email = page.getByTestId("test-send-email")
    await email.getByLabel("Send a test to").fill("owner@example.com")
    await email.getByRole("button", { name: "Send test email" }).click()
    await expect(email.getByRole("status")).toContainText("Sent to owner@example.com")
    const got = (await (await request.get(`${GOOGLE_URL}/gmail/sent`)).json()) as Sent
    expect(got.sent).toHaveLength(1)
    expect(got.sent[0].from).toBe(SHOP_GMAIL)
    expect(got.sent[0].raw).toContain(`From: ${SHOP.name} <${SHOP_GMAIL}>`)
    expect(got.sent[0].raw).toContain("To: owner@example.com")

    await card.getByRole("button", { name: "Disconnect" }).click()
    await expect(card.getByRole("status")).toHaveText("Disconnected.")
    expect(setting("gmail_refresh_token")).toBeUndefined()
    expect(((await (await request.get(`${GOOGLE_URL}/gmail/sent`)).json()) as Sent).connections).toBe(0)

    const c = db()
    const rows = c.prepare(`SELECT "detail" d FROM "AuditLog" WHERE "action" LIKE 'settings.gmail_%' ORDER BY "createdAt"`).all() as { d: string }[]
    c.close()
    expect(rows.map((r) => r.d)).toEqual([`connected ${SHOP_GMAIL}`, `disconnected ${SHOP_GMAIL}`])
  })
})
