import { test, expect } from "@playwright/test"
import Database from "better-sqlite3"
import { DB_PATH } from "./fixtures.mjs"

// No mail server here, so the alert is checked in the message log, where every
// message lands whether it was sent or failed.

function run<T>(fn: (c: Database.Database) => T): T {
  const conn = new Database(DB_PATH, { fileMustExist: true })
  try { return fn(conn) } finally { conn.close() }
}
type Comm = { channel: string; recipient: string; subject: string | null; body: string }
const comms = (recipient: string) =>
  run((c) => c.prepare(`SELECT "channel","recipient","subject","body" FROM "Communication" WHERE "recipient" = ?`).all(recipient) as Comm[])

let before: string | undefined
test.beforeAll(() => run((c) => {
  before = (c.prepare(`SELECT "value" v FROM "Setting" WHERE "key"='business_email'`).get() as { v: string } | undefined)?.v
  c.prepare(`INSERT INTO "Setting"("key","value") VALUES('business_email','desk@shop.example') ON CONFLICT("key") DO UPDATE SET "value"=excluded."value"`).run()
}))
test.afterAll(() => run((c) => {
  if (before === undefined) c.prepare(`DELETE FROM "Setting" WHERE "key"='business_email'`).run()
  else c.prepare(`UPDATE "Setting" SET "value"=? WHERE "key"='business_email'`).run(before)
}))

test("an online booking alerts the shop, and the confirmation text is logged", async ({ page }) => {
  await page.goto("/book")
  await page.locator('[name="name"]').fill("Bea Booker")
  await page.locator('[name="phone"]').fill("(212) 555-0179")
  await page.getByRole("button", { name: "Laptop", exact: true }).click()
  await page.locator('[name="notes"]').fill("Screen flickers")
  const date = page.locator('[name="appointmentDate"]')
  await date.fill((await date.getAttribute("min"))!)
  await page.locator('[name="appointmentTime"]').selectOption({ index: 1 })
  await page.locator('button[type="submit"]').click()

  await expect.poll(() => comms("desk@shop.example").length).toBe(1)
  const [alert] = comms("desk@shop.example")
  expect(alert.channel).toBe("EMAIL")
  expect(alert.subject).toContain("New booking: Bea Booker")
  expect(alert.body).toContain("Screen flickers")

  await page.goto("/appointments")
  await page.getByRole("button", { name: "Confirm" }).first().click()
  await expect.poll(() => comms("(212) 555-0179").map((m) => m.channel)).toEqual(["SMS"])
})
