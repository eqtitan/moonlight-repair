import { test, expect, type Page, type APIRequestContext } from "@playwright/test"
import { createHmac } from "node:crypto"
import Database from "better-sqlite3"
import { BASE_URL, DB_PATH, PARTS } from "./fixtures.mjs"
import { addCatalogLine, db, ticketCode } from "./helpers"

// Square card payments are recorded as payments, and voiding an invoice gives
// its deposits back. Labor $60 + 8.25% tax = $64.95 on each invoice.

const KEY = "e2e-square-signature-key"

function write(sql: string, ...params: unknown[]) {
  const conn = new Database(DB_PATH, { fileMustExist: true })
  try { conn.prepare(sql).run(...params) } finally { conn.close() }
}
function all<T>(sql: string, ...params: unknown[]): T[] {
  const conn = db()
  try { return conn.prepare(sql).all(...params) as T[] } finally { conn.close() }
}

async function newInvoice(page: Page, last: string, phone: string, deposit?: string) {
  await page.goto("/tickets/new")
  await page.getByRole("button", { name: "New customer" }).click()
  await page.locator('input[name="newCustomerFirstName"]').fill("Mo")
  await page.locator('input[name="newCustomerLastName"]').fill(last)
  await page.locator('input[name="newCustomerPhone"]').fill(phone)
  await page.getByRole("button", { name: "Next: Device →" }).click()
  await page.getByRole("button", { name: "Laptop", exact: true }).click()
  await page.getByPlaceholder("Dell, Apple, HP…").fill("Acer")
  await page.getByRole("button", { name: "Next: Issue →" }).click()
  await page.getByRole("button", { name: "Not needed — continue" }).click()
  await page.locator('input[name="title"]').fill("Fan noise")
  await page.getByRole("button", { name: "Create ticket" }).click()
  await expect(page).toHaveURL(/\/tickets\/(?!new$)[a-z0-9]+$/)
  const ticketUrl = new URL(page.url()).pathname
  const code = await ticketCode(page)
  if (deposit) {
    const card = page.getByTestId("deposits-card")
    await card.getByRole("button", { name: "+ Take deposit" }).click()
    await card.getByLabel("Deposit amount").fill(deposit)
    await card.getByLabel("Deposit note").fill("Paid up front")
    await card.getByRole("button", { name: "Save deposit" }).click()
    await expect(card.getByText("Paid up front")).toBeVisible()
  }
  await addCatalogLine(page, "labor", PARTS.labor.name)
  await page.getByRole("link", { name: "Create invoice" }).click()
  await page.getByRole("button", { name: "Create Invoice" }).click()
  await expect(page).toHaveURL(/\/invoices\/[a-z0-9]+$/)
  return { ticketUrl, code, invoiceUrl: new URL(page.url()).pathname, invoiceId: new URL(page.url()).pathname.split("/").pop()! }
}

/** A webhook body shaped like Square's documented payment.updated / payment.created examples. */
function squareEvent(type: string, paymentId: string, orderId: string, status: string, cents: number, tipCents = 0) {
  return JSON.stringify({
    merchant_id: "E2E", type, event_id: `evt-${paymentId}-${status}`, created_at: new Date().toISOString(),
    data: {
      type: "payment", id: paymentId,
      object: { payment: {
        id: paymentId, order_id: orderId, status,
        amount_money: { amount: cents, currency: "USD" },
        ...(tipCents ? { tip_money: { amount: tipCents, currency: "USD" } } : {}),
        total_money: { amount: cents + tipCents, currency: "USD" },
      } },
    },
  })
}

async function sendSquare(request: APIRequestContext, body: string, key = KEY) {
  // Square signs the notification URL followed by the raw body (HMAC-SHA256, base64).
  const signature = createHmac("sha256", key).update(`${BASE_URL}/api/webhooks/square` + body).digest("base64")
  return request.post("/api/webhooks/square", {
    data: body, headers: { "content-type": "application/json", "x-square-hmacsha256-signature": signature },
  })
}

test.describe.serial("money fixes", () => {
  test.beforeAll(() => {
    write(`INSERT INTO "Setting" ("key", "value") VALUES ('square_webhook_key', ?) ON CONFLICT("key") DO UPDATE SET "value" = excluded."value"`, KEY)
  })
  test.afterAll(() => {
    // shop-floor.spec checks the webhook fails closed with no key.
    write(`DELETE FROM "Setting" WHERE "key" = 'square_webhook_key'`)
  })

  test("a Square card payment is recorded once, as a payment, and partial payments add up", async ({ page, request }) => {
    const inv = await newInvoice(page, "Squarepay", "2125550191")
    write(`UPDATE "Invoice" SET "squareOrderId" = 'E2E-ORDER-1' WHERE "id" = ?`, inv.invoiceId)

    expect((await sendSquare(request, squareEvent("payment.updated", "PAY-1", "E2E-ORDER-1", "COMPLETED", 3000), "wrong-key")).status()).toBe(401)

    // Authorised but not completed: nothing yet.
    let res = await sendSquare(request, squareEvent("payment.created", "PAY-1", "E2E-ORDER-1", "APPROVED", 3000))
    expect(await res.json()).toMatchObject({ ok: true, recorded: false })

    res = await sendSquare(request, squareEvent("payment.updated", "PAY-1", "E2E-ORDER-1", "COMPLETED", 3000, 500))
    expect(await res.json()).toMatchObject({ recorded: true, outcome: "recorded" })
    // Square retries: the same payment again changes nothing.
    res = await sendSquare(request, squareEvent("payment.updated", "PAY-1", "E2E-ORDER-1", "COMPLETED", 3000, 500))
    expect(await res.json()).toMatchObject({ recorded: false, outcome: "already-recorded" })

    let invoice = all<{ status: string; amountPaid: number }>(`SELECT "status", "amountPaid" FROM "Invoice" WHERE "id" = ?`, inv.invoiceId)[0]
    expect(invoice).toEqual({ status: "PARTIAL", amountPaid: 30 })

    res = await sendSquare(request, squareEvent("payment.updated", "PAY-2", "E2E-ORDER-1", "COMPLETED", 3495))
    expect(await res.json()).toMatchObject({ recorded: true })
    invoice = all<{ status: string; amountPaid: number }>(`SELECT "status", "amountPaid" FROM "Invoice" WHERE "id" = ?`, inv.invoiceId)[0]
    expect(invoice).toEqual({ status: "PAID", amountPaid: 64.95 })

    const pays = all<{ amount: number; method: string; squarePaymentId: string; note: string }>(
      `SELECT "amount", "method", "squarePaymentId", "note" FROM "Payment" WHERE "invoiceId" = ? ORDER BY "createdAt"`, inv.invoiceId)
    expect(pays).toEqual([
      { amount: 30, method: "SQUARE", squarePaymentId: "PAY-1", note: "Square card payment (plus $5.00 tip)" },
      { amount: 34.95, method: "SQUARE", squarePaymentId: "PAY-2", note: "Square card payment" },
    ])

    // Paid again (e.g. the link after paying cash): recorded, because the
    // money came in, and flagged in the error log so it gets refunded.
    res = await sendSquare(request, squareEvent("payment.updated", "PAY-3", "E2E-ORDER-1", "COMPLETED", 1000))
    expect(await res.json()).toMatchObject({ recorded: true, overpaid: 10 })
    expect(all(`SELECT 1 FROM "ErrorLog" WHERE "message" LIKE '%PAY-3 overpaid%by $10.00%Refund the extra in Square.'`)).toHaveLength(1)
    expect(all<{ amountPaid: number }>(`SELECT "amountPaid" FROM "Invoice" WHERE "id" = ?`, inv.invoiceId)[0].amountPaid).toBe(64.95)

    // The payments show on the invoice and in the day's cash report.
    await page.goto(inv.invoiceUrl)
    await expect(page.getByText("PAID", { exact: true })).toBeVisible()
    await page.goto("/reports")
    await expect(page.locator("tr", { hasText: inv.code })).toHaveCount(3)
  })

  test("a payment for an order Moonlight didn't create is ignored", async ({ request }) => {
    const res = await sendSquare(request, squareEvent("payment.updated", "PAY-X", "SOMEONE-ELSES-ORDER", "COMPLETED", 1000))
    expect(await res.json()).toMatchObject({ ok: true, recorded: false, outcome: "no-matching-invoice" })
    expect(all(`SELECT 1 FROM "Payment" WHERE "squarePaymentId" = 'PAY-X'`)).toHaveLength(0)
  })

  test("voiding an invoice gives its deposit back to the ticket, to refund", async ({ page }) => {
    const inv = await newInvoice(page, "Voided", "2125550192", "50")
    await expect(page.getByText("PARTIAL")).toBeVisible()

    page.once("dialog", (d) => d.accept())
    const done = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === inv.invoiceUrl)
    await page.getByRole("button", { name: "Void" }).click()
    expect((await done).ok()).toBe(true)
    await expect(page.getByText("VOID", { exact: true })).toBeVisible()

    const invoice = all<{ status: string; amountPaid: number }>(`SELECT "status", "amountPaid" FROM "Invoice" WHERE "id" = ?`, inv.invoiceId)[0]
    expect(invoice).toEqual({ status: "VOID", amountPaid: 0 })
    expect(all(`SELECT 1 FROM "Payment" WHERE "invoiceId" = ?`, inv.invoiceId)).toHaveLength(0)
    const dep = all<{ appliedAmount: number; invoiceId: string | null }>(
      `SELECT d."appliedAmount", d."invoiceId" FROM "Deposit" d JOIN "Ticket" t ON t."id" = d."ticketId" WHERE t."ticketCode" = ?`, inv.code)
    expect(dep).toEqual([{ appliedAmount: 0, invoiceId: null }])

    await page.goto(inv.ticketUrl)
    const card = page.getByTestId("deposits-card")
    await expect(card.getByText("The invoice was voided, so $50.00 is back on the deposits.", { exact: false })).toBeVisible()
    await expect(card.getByText("Refund due: $50.00")).toBeVisible()
    await expect(card.getByRole("button", { name: "+ Take deposit" })).toHaveCount(0)
    page.once("dialog", (d) => d.accept())
    const refunded = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === inv.ticketUrl)
    await card.getByRole("button", { name: "Record refund" }).click()
    expect((await refunded).ok()).toBe(true)
    await expect(card.getByText("$50.00 refunded")).toBeVisible()

    // The cash report still has the deposit on the day it was taken, and the refund against it.
    await page.goto("/reports")
    const rows = page.locator("tr", { hasText: inv.code })
    await expect(rows).toHaveCount(2)
    await expect(rows.filter({ hasText: "Deposit refunded" })).toContainText("-$50.00")
  })
})
