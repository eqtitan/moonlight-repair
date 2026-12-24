import { test, expect, type Page } from "@playwright/test"
import { PARTS } from "./fixtures.mjs"
import { addCatalogLine, db, ticketCode } from "./helpers"

// A voided invoice can be reissued: same invoice, rebuilt, the voided version
// kept. Labor $60 + 8.25% tax = $64.95.

function all<T>(sql: string, ...params: unknown[]): T[] {
  const conn = db()
  try { return conn.prepare(sql).all(...params) as T[] } finally { conn.close() }
}

async function action(page: Page, path: string, run: () => Promise<void>) {
  const done = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === path)
  await run()
  expect((await done).ok()).toBe(true)
}

test("void, then reissue: cash kept, deposit re-applied, original kept, cash report right", async ({ page }) => {
  // Ticket with a $50 deposit, invoiced (deposit applied), plus $10 cash.
  await page.goto("/tickets/new")
  await page.getByRole("button", { name: "New customer" }).click()
  await page.locator('input[name="newCustomerFirstName"]').fill("Rey")
  await page.locator('input[name="newCustomerLastName"]').fill("Issue")
  await page.locator('input[name="newCustomerPhone"]').fill("2125550193")
  await page.getByRole("button", { name: "Next: Device →" }).click()
  await page.getByRole("button", { name: "Laptop", exact: true }).click()
  await page.getByPlaceholder("Dell, Apple, HP…").fill("Lenovo")
  await page.getByRole("button", { name: "Next: Issue →" }).click()
  await page.getByRole("button", { name: "Not needed — continue" }).click()
  await page.locator('input[name="title"]').fill("Hinge")
  await page.getByRole("button", { name: "Create ticket" }).click()
  await expect(page).toHaveURL(/\/tickets\/(?!new$)[a-z0-9]+$/)
  const ticketUrl = new URL(page.url()).pathname
  const code = await ticketCode(page)
  const card = page.getByTestId("deposits-card")
  await card.getByRole("button", { name: "+ Take deposit" }).click()
  await card.getByLabel("Deposit amount").fill("50")
  await card.getByLabel("Deposit note").fill("Parts up front")
  await card.getByRole("button", { name: "Save deposit" }).click()
  await expect(card.getByText("Parts up front")).toBeVisible()
  await addCatalogLine(page, "labor", PARTS.labor.name)
  await page.getByRole("link", { name: "Create invoice" }).click()
  await page.getByRole("button", { name: "Create Invoice" }).click()
  await expect(page).toHaveURL(/\/invoices\/[a-z0-9]+$/)
  const invoiceUrl = new URL(page.url()).pathname
  const invoiceId = invoiceUrl.split("/").pop()!

  await page.getByRole("button", { name: "Record payment" }).click()
  await page.locator('input[type="number"]').first().fill("10")
  await action(page, invoiceUrl, () => page.getByRole("button", { name: "Save payment" }).click())
  expect(all<{ amountPaid: number }>(`SELECT "amountPaid" FROM "Invoice" WHERE "id" = ?`, invoiceId)[0].amountPaid).toBe(60)

  // Void: the deposit goes back, the cash stays.
  page.once("dialog", (d) => d.accept())
  await action(page, invoiceUrl, () => page.getByRole("button", { name: "Void" }).click())
  await expect(page.getByText("VOID", { exact: true })).toBeVisible()
  expect(all<{ status: string; amountPaid: number }>(`SELECT "status", "amountPaid" FROM "Invoice" WHERE "id" = ?`, invoiceId)[0])
    .toEqual({ status: "VOID", amountPaid: 10 })

  // The ticket offers a reissue; the deposits card says so.
  await page.goto(ticketUrl)
  await expect(page.getByTestId("deposits-card")).toContainText("Reissue the invoice to apply it again")
  await page.getByRole("link", { name: "Reissue invoice" }).click()
  await expect(page.getByRole("heading", { name: "Reissue Invoice" })).toBeVisible()
  await expect(page.getByText("Already paid on the voided invoice")).toBeVisible()
  await expect(page.getByText("Deposits applied")).toBeVisible()
  await page.getByRole("button", { name: "Reissue Invoice" }).click()

  // Same invoice, rebuilt: $10 cash + $50 deposit = $60 of $64.95.
  await expect(page).toHaveURL(invoiceUrl)
  await expect(page.getByText("PARTIAL", { exact: true })).toBeVisible()
  expect(all<{ status: string; amountPaid: number; total: number }>(`SELECT "status", "amountPaid", "total" FROM "Invoice" WHERE "id" = ?`, invoiceId)[0])
    .toEqual({ status: "PARTIAL", amountPaid: 60, total: 64.95 })
  expect(all<{ amount: number; method: string; dep: number }>(
    `SELECT "amount", "method", "depositId" IS NOT NULL AS dep FROM "Payment" WHERE "invoiceId" = ? ORDER BY "createdAt"`, invoiceId))
    .toEqual([{ amount: 10, method: "CASH", dep: 0 }, { amount: 50, method: "CASH", dep: 1 }])

  // The voided version is kept and shown.
  const revs = all<{ revision: number; snapshot: string; voidedBy: string | null; reissuedBy: string | null }>(
    `SELECT "revision", "snapshot", "voidedBy", "reissuedBy" FROM "InvoiceRevision" WHERE "invoiceId" = ?`, invoiceId)
  expect(revs).toHaveLength(1)
  expect(revs[0]).toMatchObject({ revision: 1, voidedBy: "Admin", reissuedBy: "Admin" })
  expect(JSON.parse(revs[0].snapshot)).toMatchObject({ status: "VOID", total: 64.95, amountPaid: 10 })
  await expect(page.getByTestId("invoice-revisions")).toContainText("Revised once")
  await expect(page.getByTestId("invoice-revisions")).toContainText("Version 1 · $64.95")

  // Paying the rest closes it; the ticket's deposit card no longer asks for a refund.
  await page.getByRole("button", { name: "Mark Paid" }).click()
  await action(page, invoiceUrl, () => page.getByRole("button", { name: "Confirm Paid" }).click())
  await expect(page.getByText("PAID", { exact: true })).toBeVisible()
  await page.goto(ticketUrl)
  await expect(page.getByTestId("deposits-card")).not.toContainText("Refund due")

  // Cash report: deposit on its day, $10 cash, $4.95 balance; nothing double-counted.
  await page.goto("/reports")
  await expect(page.locator("tr", { hasText: code })).toHaveCount(3)

  // Only a voided invoice can be reissued; opening the builder now just shows the invoice.
  await page.goto(`/invoices/new?ticketId=${ticketUrl.split("/").pop()}`)
  await expect(page).toHaveURL(invoiceUrl)
  expect(all(`SELECT 1 FROM "InvoiceRevision" WHERE "invoiceId" = ?`, invoiceId)).toHaveLength(1)
})
