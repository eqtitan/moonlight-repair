import { test, expect } from "@playwright/test"
import { createHmac } from "node:crypto"
import Database from "better-sqlite3"
import { BASE_URL, DB_PATH, SQUARE_URL } from "./fixtures.mjs"

// A Square link asks for a fixed amount, so when the balance changes the
// invoice needs a new link and the old one has to stop working.

const KEY = "e2e-square-links-key"
const SETTINGS = { square_access_token: "e2e-square-token", square_location_id: "E2E-LOC", square_webhook_key: KEY }

function run<T>(fn: (c: Database.Database) => T): T {
  const conn = new Database(DB_PATH, { fileMustExist: true })
  try { return fn(conn) } finally { conn.close() }
}

test.beforeAll(() => run((c) => {
  for (const [k, v] of Object.entries(SETTINGS)) {
    c.prepare(`INSERT INTO "Setting"("key","value") VALUES(?,?) ON CONFLICT("key") DO UPDATE SET "value"=excluded."value"`).run(k, v)
  }
  const now = new Date().toISOString()
  c.prepare(`INSERT INTO "Customer"("id","name","phone","createdAt") VALUES('e2e-sq','Lin Ko','2125550178',?)`).run(now)
  c.prepare(`INSERT INTO "Ticket"("id","ticketCode","customerId","status","title","createdAt","updatedAt") VALUES('e2e-sq','TKT-SQLNK-00001','e2e-sq','READY','Link test',?,?)`).run(now, now)
  c.prepare(`INSERT INTO "Invoice"("id","ticketId","lineItems","subtotal","taxAmount","total","createdAt") VALUES('e2e-sq','e2e-sq','[]',100,0,100,?)`).run(now)
}))
test.afterAll(() => run((c) => {
  // shop-floor.spec and others expect Square not to be set up.
  for (const k of Object.keys(SETTINGS)) c.prepare(`DELETE FROM "Setting" WHERE "key" = ?`).run(k)
}))

test("a part payment makes the link outdated; the new one replaces it", async ({ page, request }) => {
  const links = async () => (await (await request.get(`${SQUARE_URL}/links`)).json()) as { url: string; order_id: string; amount: number; deleted: boolean }[]

  await page.goto("/invoices/e2e-sq")
  await page.getByRole("button", { name: "Generate Square Link" }).click()
  const first = page.getByRole("link", { name: /square\.example/ })
  await expect(first).toBeVisible()
  await expect(page.getByText("Send this link to the customer to pay online")).toBeVisible()
  const firstUrl = await first.textContent()

  // $30 cash: $70 is owed, the link still asks for $100.
  await page.getByRole("button", { name: "Record payment" }).click()
  await page.locator('input[type="number"]').first().fill("30")
  await page.getByRole("button", { name: "Save payment" }).click()
  await expect(page.getByText("This link asks for $100.00, but $70.00 is owed.")).toBeVisible()
  await page.reload()
  await expect(page.getByText("This link asks for $100.00, but $70.00 is owed.")).toBeVisible()

  await page.getByRole("button", { name: "Make a new link for $70.00" }).click()
  await expect(page.getByText("Send this link to the customer to pay online")).toBeVisible()
  await expect(first).not.toHaveText(firstUrl!)
  const all = await links()
  expect(all.map((l) => [l.amount, l.deleted])).toEqual([[10000, true], [7000, false]])

  // A payment that was already going through on the old link still lands here.
  const body = JSON.stringify({
    type: "payment.updated", event_id: "evt-old-link",
    data: { object: { payment: { id: "PAY-OLD-LINK", order_id: all[0].order_id, status: "COMPLETED", amount_money: { amount: 2000, currency: "USD" } } } },
  })
  const signature = createHmac("sha256", KEY).update(`${BASE_URL}/api/webhooks/square` + body).digest("base64")
  const res = await request.post("/api/webhooks/square", { data: body, headers: { "content-type": "application/json", "x-square-hmacsha256-signature": signature } })
  expect(await res.json()).toMatchObject({ recorded: true, outcome: "recorded" })
  await page.reload()
  await expect(page.getByText("This link asks for $70.00, but $50.00 is owed.")).toBeVisible()
})

test("when the old link can't be turned off, no new one is made and the reason shows", async ({ page, request }) => {
  const count = async () => ((await (await request.get(`${SQUARE_URL}/links`)).json()) as unknown[]).length
  const before = await count()
  run((c) => c.prepare(`UPDATE "Setting" SET "value" = 'wrong' WHERE "key" = 'square_access_token'`).run())
  await page.goto("/invoices/e2e-sq")
  await page.getByRole("button", { name: "Make a new link for $50.00" }).click()
  await expect(page.getByText(/couldn't be turned off, so no new one was made\. Square said: This request could not be authorized/)).toBeVisible()
  expect(await count()).toBe(before)
})
