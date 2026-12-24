import { test, expect } from "@playwright/test"
import { PARTS, BASE_URL } from "./fixtures.mjs"
import { db } from "./helpers"

// Runs after repair-flow.spec.ts (alphabetical, one worker), so Marty
// Endtoend and the Dell XPS 13 already exist.
test.describe.serial("shop floor", () => {
  test("returning customer reuses their device", async ({ page }) => {
    await page.goto("/tickets/new")
    await page.getByRole("button", { name: "Existing customer" }).click()
    await page.getByPlaceholder("Search by name or phone…").fill("Endtoend")
    await page.getByRole("button", { name: /Marty Endtoend/ }).click()
    await page.getByRole("button", { name: "Next: Device →" }).click()

    await expect(page.getByText("Brought this in before?")).toBeVisible()
    await page.getByRole("button", { name: /Dell XPS 13/ }).click()
    await expect(page.getByText("Using this device.")).toBeVisible()
    // The PIN was saved last time, so no "did you collect it?" prompt.
    await page.getByRole("button", { name: "Next: Issue →" }).click()
    await page.locator('input[name="title"]').fill("Keyboard sticks")
    await page.getByRole("button", { name: "Create ticket" }).click()
    await expect(page).toHaveURL(/\/tickets\/(?!new$)[a-z0-9]+$/) // not /tickets/new itself

    const conn = db()
    try {
      const devices = conn.prepare(`SELECT count(*) n FROM "Device" d JOIN "Customer" c ON c."id" = d."customerId" WHERE c."lastName" = 'Endtoend'`).get() as { n: number }
      expect(devices.n).toBe(1)
    } finally {
      conn.close()
    }
  })

  test("one-off line: on the ticket, never in the catalog", async ({ page }) => {
    await page.goto("/tickets")
    await page.getByText("Keyboard sticks").first().click()
    await page.getByRole("button", { name: "+ One-off item" }).click()
    await page.getByPlaceholder("What is it? (not in the catalog)").fill("E2E rush fee")
    await page.getByPlaceholder("Price").fill("25")
    await page.getByRole("button", { name: "Add", exact: true }).click()
    await expect(page.getByText("E2E rush fee ×1")).toBeVisible()
    await expect(page.getByText("$25.00").first()).toBeVisible()

    await page.goto("/inventory")
    await expect(page.getByText(PARTS.battery.name)).toBeVisible()
    await expect(page.getByText("E2E rush fee")).toHaveCount(0)
  })

  test("hourly labor bills fractional hours", async ({ page }) => {
    // Until 0.5.6 the database stored 1.5 but the app read it back as 1, so
    // 1.5 h of $65 labor billed $65 instead of $97.50.
    await page.goto("/tickets")
    await page.getByText("Keyboard sticks").first().click()
    await page.getByRole("button", { name: "+ Add line" }).click()
    await page.getByPlaceholder("Search parts & services…").fill("bench")
    await page.getByText(PARTS.hourly.name, { exact: true }).click()
    await expect(page.getByText("hrs", { exact: true })).toBeVisible()
    await page.getByRole("spinbutton").last().fill("1.5")
    await page.getByRole("button", { name: "Add", exact: true }).click()
    await expect(page.getByText(`${PARTS.hourly.name} ×1.5`)).toBeVisible()
    await expect(page.getByText("$97.50", { exact: true })).toBeVisible()
    // And it survives a reload (the value really comes back from the database).
    await page.reload()
    await expect(page.getByText(`${PARTS.hourly.name} ×1.5`)).toBeVisible()
    await expect(page.getByText("$97.50", { exact: true })).toBeVisible()
  })

  test("Low Stock lists parts, not services", async ({ page }) => {
    await page.goto("/")
    const lowStock = page.locator("h2, h3", { hasText: "Low Stock" }).locator("xpath=../..")
    await expect(lowStock.getByText(PARTS.labor.name)).toHaveCount(0)
  })
})

test.describe("access control", () => {
  test.use({ storageState: { cookies: [], origins: [] } }) // signed out

  test("staff pages send visitors to sign in", async ({ page }) => {
    for (const path of ["/", "/tickets", "/customers", "/settings", "/inventory"]) {
      await page.goto(path)
      await expect(page, path).toHaveURL(/\/login$/)
    }
  })

  test("an unknown status code is not found", async ({ page }) => {
    const res = await page.goto("/status/TKT-NOPE0-NOPE0")
    expect(res?.status()).toBe(404)
  })

  test("a forged session cookie is refused", async ({ page, context }) => {
    await context.addCookies([{ name: "bench_session", value: "e30.e30.forged", url: BASE_URL }])
    await page.goto("/settings")
    await expect(page).toHaveURL(/\/login$/)
  })

  test("the Square webhook refuses unsigned calls", async ({ request }) => {
    const res = await request.post("/api/webhooks/square", { data: {} })
    expect(res.status()).toBe(503) // no signature key configured
  })
})
