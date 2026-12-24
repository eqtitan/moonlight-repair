import { test, expect, type Page } from "@playwright/test"
import { PARTS } from "./fixtures.mjs"
import { addCatalogLine, db, ticketCode } from "./helpers"

// Deposits and "how did you hear about us".
// Labor $60 + 8.25% tax = $64.95 on each invoice.

async function intake(page: Page, last: string, phone: string, source: string) {
  await page.goto("/tickets/new")
  await page.getByRole("button", { name: "New customer" }).click()
  await page.locator('input[name="newCustomerFirstName"]').fill("Dee")
  await page.locator('input[name="newCustomerLastName"]').fill(last)
  await page.locator('input[name="newCustomerPhone"]').fill(phone)
  await page.getByLabel("How did they hear about us?").selectOption({ label: source })
  await page.getByRole("button", { name: "Next: Device →" }).click()
  await page.getByRole("button", { name: "Laptop", exact: true }).click()
  await page.getByPlaceholder("Dell, Apple, HP…").fill("Lenovo")
  await page.getByRole("button", { name: "Next: Issue →" }).click()
  await page.getByRole("button", { name: "Not needed — continue" }).click()
  await page.locator('input[name="title"]').fill("Needs a new SSD")
  await page.getByRole("button", { name: "Create ticket" }).click()
  await expect(page).toHaveURL(/\/tickets\/(?!new$)[a-z0-9]+$/)
  return { url: new URL(page.url()).pathname, code: await ticketCode(page) }
}

async function takeDeposit(page: Page, amount: string, note: string) {
  const card = page.getByTestId("deposits-card")
  await card.getByRole("button", { name: "+ Take deposit" }).click()
  await card.getByLabel("Deposit amount").fill(amount)
  await card.getByLabel("Deposit note").fill(note)
  const done = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname.startsWith("/tickets/"))
  await card.getByRole("button", { name: "Save deposit" }).click()
  expect((await done).ok()).toBe(true)
  await expect(card.getByText(note)).toBeVisible()
}

test.describe.serial("deposits and referral sources", () => {
  let first = { url: "", code: "" }

  test("intake records how the customer heard about us", async ({ page }) => {
    first = await intake(page, "Deposit", "2125550177", "Google search")
    const conn = db()
    try {
      const row = conn.prepare(
        `SELECT r."name" n FROM "Ticket" t JOIN "Customer" c ON c."id" = t."customerId" JOIN "ReferralSource" r ON r."id" = c."referralSourceId" WHERE t."ticketCode" = ?`,
      ).get(first.code) as { n: string } | undefined
      expect(row?.n).toBe("Google search")
    } finally {
      conn.close()
    }
  })

  test("a deposit is taken, printed, and applied to the invoice", async ({ page }) => {
    await page.goto(first.url)
    await takeDeposit(page, "50", "SSD paid up front")
    const card = page.getByTestId("deposits-card")
    await expect(card.getByText("$50.00 will be applied when the invoice is created.")).toBeVisible()

    const [receipt] = await Promise.all([
      page.waitForEvent("popup"),
      card.getByRole("link", { name: "Receipt" }).click(),
    ])
    await expect(receipt.getByText("DEPOSIT RECEIPT")).toBeVisible()
    await expect(receipt.getByText(`Ticket: ${first.code}`)).toBeVisible()
    await expect(receipt.locator("tr.total")).toContainText("$50.00")
    await receipt.close()

    await addCatalogLine(page, "labor", PARTS.labor.name)
    await page.getByRole("link", { name: "Create invoice" }).click()
    await expect(page.getByText("Deposits applied")).toBeVisible()
    await expect(page.getByText("−$50.00")).toBeVisible()
    await expect(page.getByText("$14.95")).toBeVisible()
    await page.getByRole("button", { name: "Create Invoice" }).click()
    await expect(page.getByText("PARTIAL")).toBeVisible()

    const conn = db()
    try {
      const pays = conn.prepare(
        `SELECT p."amount" a, p."depositId" d FROM "Payment" p JOIN "Invoice" i ON i."id" = p."invoiceId" JOIN "Ticket" t ON t."id" = i."ticketId" WHERE t."ticketCode" = ?`,
      ).all(first.code) as { a: number; d: string | null }[]
      expect(pays).toHaveLength(1)
      expect(pays[0].a).toBe(50)
      expect(pays[0].d).not.toBeNull()
    } finally {
      conn.close()
    }

    // Back on the ticket the deposit shows as applied and can't be taken again.
    await page.goto(first.url)
    await expect(card.getByText("$50.00 applied to invoice")).toBeVisible()
    await expect(card.getByRole("button", { name: "+ Take deposit" })).toHaveCount(0)
  })

  test("the cash report counts the deposit once, on the day it was taken", async ({ page }) => {
    await page.goto("/reports")
    const rows = page.locator("tr", { hasText: first.code })
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toContainText("Deposit — SSD paid up front")
    await expect(rows.first()).toContainText("$50.00")
    await expect(page.getByTestId("source-report").locator("tr", { hasText: "Google search" })).toBeVisible()
  })

  test("a deposit bigger than the bill leaves a refund due, then is refunded", async ({ page }) => {
    const second = await intake(page, "Overpaid", "2125550178", "Facebook")
    await takeDeposit(page, "100", "Big deposit")
    await addCatalogLine(page, "labor", PARTS.labor.name)
    await page.getByRole("link", { name: "Create invoice" }).click()
    await expect(page.getByText("refund due on the ticket")).toBeVisible()
    await page.getByRole("button", { name: "Create Invoice" }).click()
    await expect(page.getByText("PAID", { exact: true })).toBeVisible()

    await page.goto(second.url)
    const card = page.getByTestId("deposits-card")
    await expect(card.getByText("Refund due: $35.05")).toBeVisible()
    page.once("dialog", (d) => d.accept())
    const done = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname.startsWith("/tickets/"))
    await card.getByRole("button", { name: "Record refund" }).click()
    expect((await done).ok()).toBe(true)
    await expect(card.getByText("$35.05 refunded")).toBeVisible()
    await expect(card.getByText(/Refund due/)).toHaveCount(0)

    await page.goto("/reports")
    await expect(page.locator("tr", { hasText: "Deposit refunded" })).toContainText("-$35.05")
  })
})
