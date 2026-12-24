import { expect, type Page } from "@playwright/test"
import Database from "better-sqlite3"
import { DB_PATH } from "./fixtures.mjs"

/** Read-only look at the e2e database, for checks the UI doesn't show. */
export function db() {
  return new Database(DB_PATH, { readonly: true, fileMustExist: true })
}

export function stockOf(partId: string): number {
  const conn = db()
  try {
    return (conn.prepare(`SELECT "quantityOnHand" q FROM "Part" WHERE "id" = ?`).get(partId) as { q: number }).q
  } finally {
    conn.close()
  }
}

/** The ticket code shown in the ticket page header, e.g. TKT-ABCDE-FGHJK. */
export async function ticketCode(page: Page): Promise<string> {
  const text = await page.getByText(/^TKT-[A-Z0-9]{5}-[A-Z0-9]{5}$/).first().textContent()
  return text!.trim()
}

/**
 * Click "Advance to <status> →" and wait until the server has finished.
 * The button turns into "Updating…" the moment it's clicked, so waiting for
 * it to disappear isn't enough: on a slow CI runner the test then read the
 * database before the status change (and its stock commit) had landed.
 * Waiting for the server action's response is the real "done".
 */
export async function advanceTo(page: Page, label: string) {
  const done = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname.startsWith("/tickets/"))
  await page.getByRole("button", { name: `Advance to ${label} →` }).click()
  expect((await done).ok()).toBe(true)
  await expect(page.getByRole("button", { name: `Advance to ${label} →` })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Updating…" })).toHaveCount(0)
}

/** Add a catalog line on the ticket page by searching the picker. */
export async function addCatalogLine(page: Page, search: string, itemName: string) {
  await page.getByRole("button", { name: "+ Add line" }).click()
  await page.getByPlaceholder("Search parts & services…").fill(search)
  await page.getByText(itemName, { exact: true }).click()
  await page.getByRole("button", { name: "Add", exact: true }).click()
  await expect(page.getByText(new RegExp(`^${itemName} ×`))).toBeVisible()
}
