import { test, expect, type Page } from "@playwright/test"
import { PARTS } from "./fixtures.mjs"
import { db } from "./helpers"

// Walk-in sales are money in the drawer, so every money report counts them.
// $60 labor + 8.25% tax = $64.95.
const SALE = 64.95

const money = (s: string | null) => Number((s ?? "").replace(/[^0-9.-]/g, ""))

async function figures(page: Page) {
  await page.goto("/reports")
  const report = money(await page.getByText("Total collected").locator("xpath=following-sibling::span").textContent())
  await page.goto("/")
  const card = async (label: string) => money(await page.getByText(label, { exact: true }).locator("xpath=..").textContent())
  const today = await card("Today's Revenue")
  const month = await card("Month Revenue")
  await page.goto("/analytics")
  const year = money(await page.getByText("Total Revenue", { exact: true }).locator("xpath=following-sibling::p").textContent())
  const csv = await (await page.request.get("/api/invoices/export")).text()
  const exported = Number(csv.match(/TOTAL.*?([0-9]+\.[0-9]{2})/)![1])
  return { report, today, month, year, exported, csv }
}

test("a walk-in sale counts in every money report until it is voided", async ({ page }) => {
  const before = await figures(page)

  await page.goto("/pos")
  await page.getByPlaceholder("Name (optional)").fill("Wanda Walkin")
  await page.getByPlaceholder("Search parts & services…").fill("battery labor")
  await page.getByText(PARTS.labor.name, { exact: true }).click()
  await page.getByRole("button", { name: "Add", exact: true }).click()
  await page.getByRole("button", { name: /Complete sale/ }).click()
  await expect(page).toHaveURL(/\/sales\/[a-z0-9]+$/)
  const saleUrl = new URL(page.url()).pathname
  const number = `Sale #${saleUrl.slice(-8).toUpperCase()}`

  const after = await figures(page)
  for (const k of ["report", "today", "month", "year", "exported"] as const) {
    expect(after[k] - before[k], k).toBeCloseTo(SALE, 2)
  }
  expect(after.csv).toContain(`${number},Wanda Walkin,60.00,8.25,4.95,64.95,CASH`)
  await page.goto("/reports")
  const row = page.locator("tr", { hasText: number })
  await expect(row).toContainText("Wanda Walkin")
  await expect(row).toContainText("$64.95")
  await expect(row.getByRole("link")).toHaveAttribute("href", saleUrl)

  // Voided: the money went back, so it is gone from all of them.
  await page.goto(saleUrl)
  page.once("dialog", (d) => d.accept())
  await page.getByRole("button", { name: /Void/ }).click()
  await expect.poll(() => {
    const conn = db()
    try { return (conn.prepare(`SELECT "status" s FROM "RetailSale" WHERE "id" = ?`).get(saleUrl.split("/").pop()) as { s: string }).s } finally { conn.close() }
  }).toBe("VOID")
  const voided = await figures(page)
  for (const k of ["report", "today", "month", "year", "exported"] as const) {
    expect(voided[k] - before[k], k).toBeCloseTo(0, 2)
  }
})
