import { test, expect } from "@playwright/test"
import Database from "better-sqlite3"
import { DB_PATH } from "./fixtures.mjs"
import { db, ticketCode } from "./helpers"

// The Workbench connection (0.9.0): off by default; the owner turns it on; a tech
// starts a session on a ticket; Workbench (played here by API calls) redeems the
// code, reads the ticket and posts its report, which ends the session.

function one<T>(sql: string, ...params: unknown[]): T {
  const conn = db()
  try {
    return conn.prepare(sql).get(...params) as T
  } finally {
    conn.close()
  }
}

function write(sql: string, ...params: unknown[]) {
  const conn = new Database(DB_PATH, { fileMustExist: true })
  try {
    conn.prepare(sql).run(...params)
  } finally {
    conn.close()
  }
}

const REPORT = "<html><body><h1>Work report</h1><script>document.title='ran'</script><p>Removed temp files.</p></body></html>"
const SUMMARY = JSON.stringify({ session: "E2E-1", technician: "Ben", lines: ["Removed 1.2 GB of temporary files.", "Flushed the DNS cache."] })

test.describe.serial("Workbench connection", () => {
  let ticket = { url: "", code: "" }
  let pairCode = ""
  let token = ""

  test.afterAll(() => write(`DELETE FROM "Setting" WHERE "key" = 'workbench_api_enabled'`))

  test("is off by default: the API answers 404 and the ticket shows no Workbench card", async ({ page }) => {
    const res = await page.request.post("/api/workbench/pair", { data: { code: "123456" } })
    expect(res.status()).toBe(404)

    await page.goto("/tickets/new")
    await page.getByRole("button", { name: "New customer" }).click()
    await page.locator('input[name="newCustomerFirstName"]').fill("Wren")
    await page.locator('input[name="newCustomerLastName"]').fill("Workbench")
    await page.locator('input[name="newCustomerPhone"]').fill("2125550177")
    await page.getByRole("button", { name: "Next: Device →" }).click()
    await page.getByRole("button", { name: "Laptop", exact: true }).click()
    await page.getByPlaceholder("Dell, Apple, HP…").fill("Acer")
    await page.getByRole("button", { name: "Next: Issue →" }).click()
    await page.getByRole("button", { name: "Not needed — continue" }).click()
    await page.locator('input[name="title"]').fill("Pop-ups and slow")
    await page.getByRole("button", { name: "Create ticket" }).click()
    await expect(page).toHaveURL(/\/tickets\/(?!new$)[a-z0-9]+$/)
    ticket = { url: new URL(page.url()).pathname, code: await ticketCode(page) }
    await expect(page.getByTestId("workbench-card")).toHaveCount(0)
  })

  test("the owner turns it on in Settings", async ({ page }) => {
    await page.goto("/settings")
    await page.getByRole("button", { name: "Integrations" }).click()
    const sw = page.getByRole("switch", { name: "Workbench connection" })
    await expect(sw).toHaveAttribute("aria-checked", "false")
    await sw.click()
    await expect(sw).toHaveAttribute("aria-checked", "true")
    expect(one<{ value: string }>(`SELECT "value" FROM "Setting" WHERE "key" = 'workbench_api_enabled'`).value).toBe("true")
  })

  test("a tech starts a session and gets a one-time code", async ({ page }) => {
    await page.goto(ticket.url)
    const card = page.getByTestId("workbench-card")
    await card.getByRole("button", { name: "Start Workbench session" }).click()
    const shown = (await card.getByTestId("workbench-code").textContent())!
    pairCode = shown.replace(/\s/g, "")
    expect(pairCode).toMatch(/^\d{6}$/)
    const row = one<{ codeHash: string; n: number }>(`SELECT "codeHash", (SELECT COUNT(*) FROM "WorkbenchPairing") n FROM "WorkbenchPairing" ORDER BY "createdAt" DESC LIMIT 1`)
    expect(row.codeHash).not.toContain(pairCode) // only the hash is stored
  })

  test("Workbench redeems the code once and reads the ticket", async ({ playwright }) => {
    const api = await playwright.request.newContext({ baseURL: new URL(test.info().project.use.baseURL!).origin, storageState: { cookies: [], origins: [] } })
    const bad = await api.post("/api/workbench/pair", { data: { code: "000000" === pairCode ? "111111" : "000000" } })
    expect(bad.status()).toBe(401)

    const ok = await api.post("/api/workbench/pair", { data: { code: `${pairCode.slice(0, 3)} ${pairCode.slice(3)}` } })
    expect(ok.status()).toBe(200)
    const body = await ok.json()
    token = body.token
    expect(body.ticket).toMatchObject({ ticketCode: ticket.code, title: "Pop-ups and slow", customer: { name: "Wren Workbench" } })
    expect(JSON.stringify(body.ticket)).not.toMatch(/2125550177|quote|invoice/i)

    const again = await api.post("/api/workbench/pair", { data: { code: pairCode } })
    expect(again.status()).toBe(401)

    const t = await api.get("/api/workbench/ticket", { headers: { authorization: `Bearer ${token}` } })
    expect((await t.json()).ticket.ticketCode).toBe(ticket.code)
    expect((await api.get("/api/workbench/ticket")).status()).toBe(401)
    await api.dispose()
  })

  test("the report lands on the ticket and ends the session", async ({ page, playwright }) => {
    const api = await playwright.request.newContext({ baseURL: new URL(test.info().project.use.baseURL!).origin, storageState: { cookies: [], origins: [] } })
    const post = () => api.post("/api/workbench/report", {
      headers: { authorization: `Bearer ${token}` },
      multipart: { report: { name: "report.html", mimeType: "text/html", buffer: Buffer.from(REPORT) }, summary: SUMMARY, emailCustomer: "true" },
    })
    const res = await post()
    expect(res.status()).toBe(200)
    expect((await res.json()).emailed).toBe(false) // no SMTP set up in e2e
    expect((await post()).status()).toBe(401) // the token was revoked
    expect((await api.get("/api/workbench/ticket", { headers: { authorization: `Bearer ${token}` } })).status()).toBe(401)
    await api.dispose()

    await page.goto(ticket.url)
    await expect(page.getByText("Workbench session E2E-1 by Ben: 2 item(s).", { exact: false })).toBeVisible()
    const link = page.getByTestId("workbench-card").getByRole("link", { name: /Workbench report E2E-1/ })
    await expect(link).toBeVisible()
    const href = (await link.getAttribute("href"))!
    const file = await page.request.get(href)
    expect(file.status()).toBe(200)
    expect(file.headers()["content-security-policy"]).toContain("sandbox")
    expect(await file.text()).toBe(REPORT)
    // Opened in the browser, the report's script must not run (it would set the title).
    const view = await page.context().newPage()
    await view.goto(href)
    await expect(view.getByRole("heading", { name: "Work report" })).toBeVisible()
    expect(await view.title()).not.toBe("ran")
    await view.close()

    const anon = await playwright.request.newContext({ baseURL: new URL(test.info().project.use.baseURL!).origin, storageState: { cookies: [], origins: [] } })
    expect((await anon.get(href, { maxRedirects: 0 })).status()).not.toBe(200) // staff only
    await anon.dispose()
  })

  test("turning it off ends open codes and the API answers 404 again", async ({ page }) => {
    await page.goto(ticket.url)
    await page.getByTestId("workbench-card").getByRole("button", { name: "Start Workbench session" }).click()
    const code = (await page.getByTestId("workbench-code").textContent())!.replace(/\s/g, "")

    await page.goto("/settings")
    await page.getByRole("button", { name: "Integrations" }).click()
    await page.getByRole("switch", { name: "Workbench connection" }).click()
    await expect(page.getByRole("switch", { name: "Workbench connection" })).toHaveAttribute("aria-checked", "false")
    expect((await page.request.post("/api/workbench/pair", { data: { code } })).status()).toBe(404)
    expect(one<{ n: number }>(`SELECT COUNT(*) n FROM "WorkbenchPairing" WHERE "revokedAt" IS NULL`).n).toBe(0)
  })
})
