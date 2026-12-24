import { test, expect } from "@playwright/test"
import { SHOP, PARTS } from "./fixtures.mjs"
import { addCatalogLine, advanceTo, stockOf, ticketCode } from "./helpers"

// One repair from drop-off to pickup, as the tech and as the customer. The
// quote/invoice double charge,
// the hidden quote and stock-at-quote-time bugs were all on this path.
// battery $89 + labor $60 = $149, plus 8.25% tax = $161.29.
test.describe.serial("a repair, intake to pickup", () => {
  let ticketUrl = ""
  let code = ""

  test("intake: new customer, device, issue", async ({ page }) => {
    await page.goto("/tickets/new")
    await page.getByRole("button", { name: "New customer" }).click()
    await page.locator('input[name="newCustomerFirstName"]').fill("Marty")
    await page.locator('input[name="newCustomerLastName"]').fill("Endtoend")
    await page.locator('input[name="newCustomerPhone"]').fill("2125550142")
    await page.locator('input[name="newCustomerEmail"]').fill("marty@example.com")
    await page.getByRole("button", { name: "Next: Device →" }).click()

    await page.getByRole("button", { name: "Laptop", exact: true }).click()
    await page.getByPlaceholder("Dell, Apple, HP…").fill("Dell")
    await page.getByPlaceholder("Start typing…").fill("XPS 13")
    await page.locator('input[name="serialNumber"]').fill("E2E-SER-1")
    await page.locator('textarea[name="conditionNotes"]').fill("Scratch on lid")
    await page.locator('input[name="customerPassword"]').fill("1234")
    await page.getByRole("button", { name: "Next: Issue →" }).click()

    await page.locator('input[name="title"]').fill("Battery dies fast")
    await page.locator('textarea[name="reportedIssue"]').fill("Lasts 20 minutes off the charger.")
    await page.getByRole("button", { name: "Create ticket" }).click()

    await expect(page).toHaveURL(/\/tickets\/(?!new$)[a-z0-9]+$/) // not /tickets/new itself
    ticketUrl = new URL(page.url()).pathname
    code = await ticketCode(page)
    await expect(page.getByText("At drop-off")).toBeVisible()
    await expect(page.getByText("Lasts 20 minutes off the charger.")).toBeVisible()
    await expect(page.getByText("Scratch on lid")).toBeVisible()
  })

  test("quote: lines, totals, and an empty quote can't be sent", async ({ page }) => {
    await page.goto(ticketUrl)
    await advanceTo(page, "Diagnose")
    // Nothing on it yet: sending is refused, with a reason.
    await page.getByRole("button", { name: "Advance to Quote Sent →" }).click()
    await expect(page.getByText("Add parts & services or set a quote before sending it to the customer.")).toBeVisible()
    await addCatalogLine(page, "battery", PARTS.battery.name)
    await addCatalogLine(page, "labor", PARTS.labor.name)
    await expect(page.getByText("$149.00 from lines")).toBeVisible()
    await expect(page.getByText("The customer sees $161.29 with tax.")).toBeVisible()
    // A quoted part is not taken from stock yet.
    expect(stockOf(PARTS.battery.id)).toBe(PARTS.battery.stock)
    await advanceTo(page, "Quote Sent")
  })

  test("customer: sees the price, then approves", async ({ browser }) => {
    const customer = await browser.newContext() // no staff session
    const page = await customer.newPage()
    await page.goto(`/status/${code}`)
    await expect(page.getByRole("heading", { name: "Your quote" })).toBeVisible()
    await expect(page.getByText(PARTS.battery.name)).toBeVisible()
    await expect(page.getByText("$161.29")).toBeVisible()
    await expect(page.getByText(`Includes a ${SHOP.warrantyDays}-day warranty`)).toBeVisible()
    await page.getByRole("button", { name: "Approve quote" }).click()
    // The page refreshes into the approved state.
    await expect(page.getByRole("heading", { name: "Repair Approved" })).toBeVisible()
    await customer.close()
  })

  test("repair: stock is taken when the repair starts", async ({ page }) => {
    await page.goto(ticketUrl)
    await expect(page.getByText("Approved", { exact: true }).first()).toBeVisible()
    expect(stockOf(PARTS.battery.id)).toBe(PARTS.battery.stock)
    await advanceTo(page, "In Repair")
    expect(stockOf(PARTS.battery.id)).toBe(PARTS.battery.stock - 1)

    const resolution = page.locator("h3", { hasText: "Resolution" }).locator("xpath=../..")
    await resolution.getByRole("button", { name: "Edit" }).click()
    await resolution.locator("textarea").fill("Replaced battery. Holds a full charge.")
    await resolution.getByRole("button", { name: "Save" }).click()
    await expect(page.getByText("Replaced battery. Holds a full charge.")).toBeVisible()
    await advanceTo(page, "Ready")
  })

  test("invoice: no double-charged labor, paid in cash", async ({ page }) => {
    await page.goto(ticketUrl)
    await page.getByRole("link", { name: "Create invoice" }).click()
    await expect(page).toHaveURL(/\/invoices\/new/)
    await expect(page.getByText("$161.29", { exact: true })).toBeVisible()
    await expect(page.getByText("$325.57")).toHaveCount(0) // the old double charge
    await page.getByRole("button", { name: "Create Invoice" }).click()
    await expect(page.getByText("DRAFT")).toBeVisible()
    await page.getByRole("button", { name: "Record payment" }).click()
    await page.getByRole("button", { name: "Save payment" }).click()
    await expect(page.getByText("PAID", { exact: true })).toBeVisible()

    // The receipt opens in a new tab.
    const [receipt] = await Promise.all([
      page.waitForEvent("popup"),
      page.getByRole("link", { name: "Print receipt →" }).click(),
    ])
    await expect(receipt.getByText(SHOP.name).first()).toBeVisible()
    await expect(receipt.getByText(/S\/N E2E-SER-1/)).toBeVisible()
    await expect(receipt.getByText("Work performed")).toBeVisible()
    await expect(receipt.getByText(`${SHOP.warrantyDays}-day warranty on this repair`)).toBeVisible()
  })

  test("pickup: closing an unsigned ticket asks first", async ({ page, browser }) => {
    await page.goto(ticketUrl)
    let prompt = ""
    page.once("dialog", async (d) => { prompt = d.message(); await d.accept() })
    await advanceTo(page, "Closed")
    expect(prompt).toContain("authorization was never marked signed")
    await expect(page.getByText(/Covered until/)).toBeVisible()

    const customer = await browser.newContext()
    const status = await customer.newPage()
    await status.goto(`/status/${code}`)
    await expect(status.getByText("Picked up. Thanks for choosing us!")).toBeVisible()
    await expect(status.getByText("Repairing", { exact: true })).toBeVisible()
    await expect(status.locator(`a[href^="tel:"]`)).toHaveText(SHOP.phone)

    // Every step fits, and "Ready" and "Done" used to run together.
    const progress = status.getByRole("list", { name: "Repair progress" })
    const ready = (await progress.getByText("Ready", { exact: true }).boundingBox())!
    const doneStep = (await progress.getByText("Done", { exact: true }).boundingBox())!
    expect(doneStep.x - (ready.x + ready.width)).toBeGreaterThan(4)
    for (const width of [1280, 390, 320]) {
      await status.setViewportSize({ width, height: 800 })
      await expect(progress.getByText("Done", { exact: true })).toBeInViewport({ ratio: 1 })
      expect(await progress.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
    }
    await customer.close()
  })
})
