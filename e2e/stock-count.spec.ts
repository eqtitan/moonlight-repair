import { test, expect, type Page } from "@playwright/test"
import { createHmac } from "node:crypto"
import Database from "better-sqlite3"
import { BASE_URL, DB_PATH } from "./fixtures.mjs"
import { db } from "./helpers"

// Stock count: count on the page (typing or scanning a SKU), a manager
// finishes, the differences are applied without undoing sales made meanwhile,
// uncounted parts stay put, and every change lands in the stock history.

const A = { id: "e2e-count-a", sku: "CNT-A", name: "E2E count fan", qty: 4, cost: 10 }
const B = { id: "e2e-count-b", sku: "CNT-B", name: "E2E count SSD", qty: 2, cost: 25 }
const C = { id: "e2e-count-c", sku: "CNT-C", name: "E2E count cable", qty: 7, cost: 1 }
const TECH_ID = "e2e-count-tech"

function write(sql: string, ...params: unknown[]) {
  const conn = new Database(DB_PATH, { fileMustExist: true })
  try { conn.prepare(sql).run(...params) } finally { conn.close() }
}
function one<T>(sql: string, ...params: unknown[]): T {
  const conn = db()
  try { return conn.prepare(sql).get(...params) as T } finally { conn.close() }
}
const qty = (id: string) => one<{ q: number }>(`SELECT "quantityOnHand" AS q FROM "Part" WHERE "id" = ?`, id).q

function techCookie() {
  const b = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url")
  const now = Math.floor(Date.now() / 1000)
  const h = b({ alg: "HS256" })
  const p = b({ uid: TECH_ID, name: "Tia Tech", role: "TECH", sv: 0, iat: now, exp: now + 600 })
  const sig = createHmac("sha256", "e2e-only-not-a-secret").update(`${h}.${p}`).digest("base64url")
  return { name: "bench_session", value: `${h}.${p}.${sig}`, url: BASE_URL }
}

async function countInto(page: Page, name: string, value: string) {
  const box = page.getByLabel(`Count for ${name}`)
  await box.fill(value)
  await box.blur()
  await expect(page.getByTestId(`count-row-${[A, B, C].find((p) => p.name === name)!.id}`)).toContainText("saved")
}

test.describe.serial("stock count", () => {
  test.beforeAll(() => {
    const now = new Date().toISOString()
    for (const p of [A, B, C]) {
      write(`INSERT INTO "Part" ("id","kind","name","sku","sellPrice","taxable","active","quantityOnHand","costPrice","lowStockThreshold","createdAt") VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        p.id, "PART", p.name, p.sku, 20, 1, 1, p.qty, p.cost, 1, now)
    }
    write(`INSERT INTO "Technician" ("id","name","email","passwordHash","role","active","sessionVersion","createdAt") VALUES (?,?,?,?, 'TECH', 1, 0, ?)`,
      TECH_ID, "Tia Tech", "tia@example.com", "not-a-real-hash", now)
  })
  test.afterAll(() => {
    write(`DELETE FROM "Technician" WHERE "id" = ?`, TECH_ID)
  })

  test("a manual change keeps its reason in the stock history", async ({ page }) => {
    await page.goto(`/inventory/${B.id}`)
    await page.getByLabel("Reason for stock change").fill("Dropped one")
    const done = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === `/inventory/${B.id}`)
    await page.getByRole("button", { name: "−" }).click()
    expect((await done).ok()).toBe(true)
    await expect(page.getByTestId("stock-history")).toContainText("Dropped one")
    await expect(page.getByTestId("stock-history")).toContainText("2 → 1")
    expect(qty(B.id)).toBe(1)
  })

  test("cancelling a count changes nothing", async ({ page }) => {
    await page.goto("/inventory")
    await page.getByRole("link", { name: "Stock count" }).click()
    await page.getByRole("button", { name: "Start a count" }).click()
    await expect(page).toHaveURL(/\/inventory\/count\/[a-z0-9]+$/)
    await countInto(page, A.name, "99")
    page.once("dialog", (d) => d.accept())
    await page.getByRole("button", { name: "Cancel count" }).click()
    await expect(page).toHaveURL(/\/inventory\/count$/)
    await expect(page.getByTestId("past-counts")).toContainText("Cancelled")
    expect(qty(A.id)).toBe(4)
  })

  test("count, a sale meanwhile, a tech can't finish, the manager does", async ({ page, browser }) => {
    await page.goto("/inventory/count")
    await page.getByRole("button", { name: "Start a count" }).click()
    await expect(page).toHaveURL(/\/inventory\/count\/[a-z0-9]+$/)
    const countUrl = new URL(page.url()).pathname

    // A barcode scanner types the SKU and Enter: the cursor lands on that part.
    await page.getByLabel("Scan or type a SKU").fill("cnt-a")
    await page.getByLabel("Scan or type a SKU").press("Enter")
    await expect(page.getByLabel(`Count for ${A.name}`)).toBeFocused()
    await countInto(page, A.name, "6")          // Moonlight had 4: +2
    await page.getByLabel("Search parts").fill("count ssd")
    await countInto(page, B.name, "3")          // Moonlight had 1: +2
    await page.getByLabel("Search parts").fill("")
    await page.getByLabel("Scan or type a SKU").fill("NOPE-1")
    await page.getByLabel("Scan or type a SKU").press("Enter")
    await expect(page.getByText('No part with SKU or name "NOPE-1"')).toBeVisible()
    await expect(page.getByTestId("count-progress")).toContainText("2 of")
    await expect(page.getByTestId("count-review")).toContainText("4 over, 0 short")
    await expect(page.getByTestId("count-review")).toContainText("Net $70.00")   // 2×$10 + 2×$25

    // One fan goes out on a repair after it was counted (stands in for a sale or ticket).
    write(`UPDATE "Part" SET "quantityOnHand" = "quantityOnHand" - 1 WHERE "id" = ?`, A.id)

    // A tech can count but not finish.
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } })
    await ctx.addCookies([techCookie()])
    const tech = await ctx.newPage()
    await tech.goto(countUrl)
    await expect(tech.getByText("A manager or the owner finishes the count.")).toBeVisible()
    await expect(tech.getByRole("button", { name: "Finish count" })).toHaveCount(0)
    await ctx.close()

    page.once("dialog", (d) => d.accept())
    await page.getByRole("button", { name: "Finish count" }).click()
    await expect(page.getByRole("heading", { name: "Stock count · finished" })).toBeVisible()
    await expect(page.getByTestId("count-changes")).toContainText(A.name)
    await expect(page.getByTestId("count-changes")).toContainText("$70.00")

    // Fan: 3 now (4 − 1 used) + 2 found = 5, so the repair isn't undone. SSD: 1 + 2 = 3. Cable not counted: unchanged.
    expect([qty(A.id), qty(B.id), qty(C.id)]).toEqual([5, 3, 7])
    const adj = one<{ n: number }>(`SELECT count(*) AS n FROM "StockAdjustment" WHERE "source" = 'COUNT' AND "partId" IN (?, ?, ?)`, A.id, B.id, C.id)
    expect(adj.n).toBe(2)

    await page.goto("/inventory/count")
    await expect(page.getByTestId("past-counts")).toContainText("Finished")
    await expect(page.getByTestId("past-counts")).toContainText("2 changed (4 units, +$70.00)")
    await page.goto(`/inventory/${A.id}`)
    await expect(page.getByTestId("stock-history").getByRole("link", { name: "Stock count" })).toBeVisible()
    await expect(page.getByTestId("stock-history")).toContainText("3 → 5")
  })
})
