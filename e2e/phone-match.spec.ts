import { test, expect } from "@playwright/test"
import Database from "better-sqlite3"
import { DB_PATH } from "./fixtures.mjs"

// The PC Repair Tracker import stores numbers as "(212) 555-0168". Typing the
// same number any other way at intake used to miss the customer.
test("intake finds a returning customer however the phone was typed", async ({ page }) => {
  const conn = new Database(DB_PATH, { fileMustExist: true })
  try {
    conn.prepare(`INSERT INTO "Customer"("id","name","firstName","lastName","phone","createdAt") VALUES('e2e-phone','Fran Formatted','Fran','Formatted','(212) 555-0168',?)`)
      .run(new Date().toISOString())
  } finally { conn.close() }

  await page.goto("/tickets/new")
  await page.getByRole("button", { name: "New customer" }).click()
  const phone = page.locator('input[name="newCustomerPhone"]')
  for (const typed of ["2125550168", "212-555-0168", "+1 212 555 0168"]) {
    await phone.fill(typed)
    await phone.blur()
    await expect(page.getByText("Phone matches existing customer"), typed).toContainText("Fran Formatted")
    await phone.fill("2125559999")
    await phone.blur()
    await expect(page.getByText("Phone matches existing customer")).toHaveCount(0)
  }
})
