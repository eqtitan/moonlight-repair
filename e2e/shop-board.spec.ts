import { test, expect, type Page } from "@playwright/test"
import { db } from "./helpers"

// Shop board: sticky notes / to-dos and benches.

function one<T>(sql: string, ...params: unknown[]): T {
  const conn = db()
  try {
    return conn.prepare(sql).get(...params) as T
  } finally {
    conn.close()
  }
}

function localDate(offsetDays = 0) {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

/** Wait for the server action a click triggers. */
async function action(page: Page, path: string, click: () => Promise<void>) {
  const done = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === path)
  await click()
  expect((await done).ok()).toBe(true)
}

test.describe.serial("shop board", () => {
  let t = { id: "", ticketCode: "" }

  test.beforeAll(() => {
    t = one<{ id: string; ticketCode: string }>(`SELECT "id", "ticketCode" FROM "Ticket" ORDER BY "createdAt" LIMIT 1`)
  })

  test("a note on the dashboard links a ticket by code, and overdue ones stand out", async ({ page }) => {
    await page.goto("/")
    const board = page.getByTestId("sticky-notes")
    await board.getByRole("button", { name: "+ Add note" }).click()
    await board.getByLabel("Note", { exact: true }).fill("Call back about the quote")
    await board.getByLabel("Note type").selectOption({ label: "Call back" })
    await board.getByLabel("Due date").fill(localDate(-1))
    await board.getByLabel("Ticket code").fill(t.ticketCode.toLowerCase())
    await action(page, "/", () => board.getByRole("button", { name: "Save note" }).click())

    const note = board.getByTestId("sticky-note").filter({ hasText: "Call back about the quote" })
    await expect(note.getByText(/^Overdue · /)).toBeVisible()
    await expect(note.getByRole("link", { name: t.ticketCode })).toBeVisible()
    await expect(board.getByText("1 overdue")).toBeVisible()

    const row = one<{ ticketId: string; kind: string; customerId: string | null }>(
      `SELECT "ticketId", "kind", "customerId" FROM "StickyNote" WHERE "body" = 'Call back about the quote'`)
    expect(row.ticketId).toBe(t.id)
    expect(row.kind).toBe("CALLBACK")
    expect(row.customerId).not.toBeNull()
  })

  test("an unknown ticket code is refused", async ({ page }) => {
    await page.goto("/")
    const board = page.getByTestId("sticky-notes")
    await board.getByRole("button", { name: "+ Add note" }).click()
    await board.getByLabel("Note", { exact: true }).fill("Nobody")
    await board.getByLabel("Ticket code").fill("TKT-NOPE0-NOPE0")
    await board.getByRole("button", { name: "Save note" }).click()
    await expect(board.getByText("No ticket TKT-NOPE0-NOPE0")).toBeVisible()
  })

  test("the linked ticket shows the note, and notes added there are linked", async ({ page }) => {
    await page.goto(`/tickets/${t.id}`)
    const card = page.getByTestId("sticky-notes")
    await expect(card.getByText("Call back about the quote")).toBeVisible()
    await card.getByRole("button", { name: "+ Add note" }).click()
    await card.getByLabel("Note", { exact: true }).fill("Order a replacement hinge")
    await card.getByLabel("Note type").selectOption({ label: "Order" })
    await card.getByLabel("Due date").fill(localDate(0))
    await action(page, `/tickets/${t.id}`, () => card.getByRole("button", { name: "Save note" }).click())
    await expect(card.getByTestId("sticky-note").filter({ hasText: "Order a replacement hinge" }).getByText(/^Today · /)).toBeVisible()
    expect(one<{ n: number }>(`SELECT count(*) n FROM "StickyNote" WHERE "ticketId" = ? AND "body" = 'Order a replacement hinge'`, t.id).n).toBe(1)

    await page.goto("/")
    await expect(page.getByTestId("sticky-note").filter({ hasText: "Order a replacement hinge" })).toBeVisible()
  })

  test("ticking a note off removes it from the board, and Undo brings it back", async ({ page }) => {
    await page.goto("/")
    const board = page.getByTestId("sticky-notes")
    await action(page, "/", () => board.getByLabel("Done: Call back about the quote").check())
    await expect(board.getByTestId("sticky-note").filter({ hasText: "Call back about the quote" })).toHaveCount(0)
    expect(one<{ done: number }>(`SELECT "doneAt" IS NOT NULL done FROM "StickyNote" WHERE "body" = 'Call back about the quote'`).done).toBe(1)

    await action(page, "/", () => board.getByRole("button", { name: "Undo" }).click())
    await expect(board.getByTestId("sticky-note").filter({ hasText: "Call back about the quote" })).toBeVisible()
    expect(one<{ done: number }>(`SELECT "doneAt" IS NOT NULL done FROM "StickyNote" WHERE "body" = 'Call back about the quote'`).done).toBe(0)
  })

  test("a ticket is put on a bench, and the tickets list filters by it", async ({ page }) => {
    await page.goto(`/tickets/${t.id}`)
    const picker = page.getByTestId("bench-picker")
    await action(page, `/tickets/${t.id}`, async () => { await picker.getByLabel("Bench or shelf").selectOption({ label: "Bench 2" }) })
    await expect(picker.getByText("Bench 2", { exact: true }).first()).toBeVisible()
    expect(one<{ benchId: string }>(`SELECT "benchId" FROM "Ticket" WHERE "id" = ?`, t.id).benchId).toBe("bench-2")

    await page.goto("/tickets")
    await page.getByTestId("bench-filter").getByRole("link", { name: "Bench 2" }).click()
    await expect(page).toHaveURL(/bench=bench-2/)
    await expect(page.getByText(t.ticketCode)).toBeVisible()
    await page.getByTestId("bench-filter").getByRole("link", { name: "Not set" }).click()
    await expect(page).toHaveURL(/bench=none/)
    await expect(page.getByText(t.ticketCode)).toHaveCount(0)
  })

  test("benches are edited on Settings → Forms; a removed one is retired", async ({ page }) => {
    await page.goto("/settings")
    await page.getByRole("button", { name: "Forms", exact: true }).click()
    await page.getByLabel("New bench or shelf").fill("Cubby")
    await page.getByLabel("New bench or shelf").press("Enter")
    await page.getByRole("button", { name: "Change colour of Cubby" }).click()
    await page.getByRole("button", { name: "Remove Shelf A" }).click()
    await action(page, "/settings", () => page.getByRole("button", { name: "Save intake config" }).click())

    expect(one<{ color: string; active: number }>(`SELECT "color", "active" FROM "Bench" WHERE "name" = 'Cubby'`)).toEqual({ color: "violet", active: 1 })
    expect(one<{ active: number }>(`SELECT "active" FROM "Bench" WHERE "name" = 'Shelf A'`).active).toBe(0)

    await page.goto(`/tickets/${t.id}`)
    const select = page.getByTestId("bench-picker").getByLabel("Bench or shelf")
    await expect(select.locator("option", { hasText: "Cubby" })).toHaveCount(1)
    await expect(select.locator("option", { hasText: "Shelf A" })).toHaveCount(0)
  })
})
