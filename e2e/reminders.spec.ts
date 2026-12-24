import { test, expect, type Page } from "@playwright/test"
import net from "node:net"
import Database from "better-sqlite3"
import { DB_PATH, SHOP } from "./fixtures.mjs"
import { db, ticketCode } from "./helpers"

// Service reminders and common problems.
// Sending is proven against a throwaway SMTP server run by this test,
// so no real email leaves the machine.

const CRON = { "x-cron-secret": "e2e-only" }

/** Change the e2e database directly, for setup the UI deliberately can't do (e.g. backdating). */
function write(sql: string, ...params: unknown[]) {
  const conn = new Database(DB_PATH, { fileMustExist: true })
  try {
    conn.prepare(sql).run(...params)
  } finally {
    conn.close()
  }
}

function one<T>(sql: string, ...params: unknown[]): T {
  const conn = db()
  try {
    return conn.prepare(sql).get(...params) as T
  } finally {
    conn.close()
  }
}

function localDate(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

/** A minimal SMTP server: accepts PLAIN auth and any message, and keeps what it received. */
function fakeSmtp() {
  const messages: string[] = []
  const server = net.createServer((sock) => {
    let inData = false
    let buf = ""
    sock.write("220 fake ESMTP\r\n")
    sock.on("data", (chunk) => {
      buf += chunk.toString("utf8")
      if (inData) {
        const end = buf.indexOf("\r\n.\r\n")
        if (end === -1) return
        messages.push(buf.slice(0, end))
        buf = buf.slice(end + 5)
        inData = false
        sock.write("250 queued\r\n")
      }
      let nl: number
      while (!inData && (nl = buf.indexOf("\r\n")) !== -1) {
        const line = buf.slice(0, nl)
        buf = buf.slice(nl + 2)
        const cmd = line.slice(0, 4).toUpperCase()
        if (cmd === "EHLO") sock.write("250-fake\r\n250-AUTH PLAIN\r\n250 OK\r\n")
        else if (cmd === "HELO") sock.write("250 fake\r\n")
        else if (cmd === "AUTH") sock.write(line.split(" ").length > 2 ? "235 ok\r\n" : "334 \r\n")
        else if (cmd === "DATA") { inData = true; sock.write("354 go\r\n") }
        else if (cmd === "QUIT") { sock.end("221 bye\r\n") }
        else if (line.length > 20 && !line.includes(" ")) sock.write("235 ok\r\n") // PLAIN credentials on their own line
        else sock.write("250 ok\r\n")
      }
    })
    sock.on("error", () => {})
  })
  return {
    messages,
    start: () => new Promise<number>((resolve) => server.listen(0, "127.0.0.1", () => resolve((server.address() as net.AddressInfo).port))),
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  }
}

async function cron(page: Page) {
  const res = await page.request.get("/api/cron/reminders", { headers: CRON })
  expect(res.ok()).toBe(true)
  return res.json()
}

test.describe.serial("service reminders and common problems", () => {
  let ticket = { url: "", code: "" }

  test.afterAll(() => {
    write(`DELETE FROM "Setting" WHERE "key" IN ('smtp_host','smtp_port','smtp_user','smtp_pass','smtp_from')`)
    write(`UPDATE "Setting" SET "value" = 'false' WHERE "key" = 'reminders_enabled'`)
  })

  test("the booking form offers only public common problems", async ({ browser }) => {
    const guest = await browser.newContext({ storageState: { cookies: [], origins: [] } })
    const page = await guest.newPage()
    await page.goto("/book")
    const chips = page.getByTestId("common-problems")
    await expect(chips.getByRole("button", { name: "Cracked screen" })).toBeVisible()
    await expect(chips.getByRole("button", { name: "Forgot password" })).toHaveCount(0)
    await chips.getByRole("button", { name: "Liquid spill" }).click()
    await expect(page.locator('textarea[name="notes"]')).toHaveValue("Liquid spill")
    await guest.close()
  })

  test("a common problem fills the issue at intake", async ({ page }) => {
    await page.goto("/tickets/new")
    await page.getByRole("button", { name: "New customer" }).click()
    await page.locator('input[name="newCustomerFirstName"]').fill("Rae")
    await page.locator('input[name="newCustomerLastName"]').fill("Reminder")
    await page.locator('input[name="newCustomerPhone"]').fill("2125550188")
    await page.locator('input[name="newCustomerEmail"]').fill("rae@example.test")
    await page.getByRole("button", { name: "Next: Device →" }).click()
    await page.getByRole("button", { name: "Laptop", exact: true }).click()
    await page.getByPlaceholder("Dell, Apple, HP…").fill("Lenovo")
    await page.getByRole("button", { name: "Next: Issue →" }).click()
    await page.getByRole("button", { name: "Not needed — continue" }).click()
    const chips = page.getByTestId("common-problems")
    await chips.getByRole("button", { name: "Slow or freezing" }).click()
    await chips.getByRole("button", { name: "Forgot password" }).click()
    await expect(page.locator('input[name="title"]')).toHaveValue("Slow or freezing")
    await expect(page.locator('textarea[name="reportedIssue"]')).toHaveValue("Slow or freezing\nForgot password")
    await page.getByRole("button", { name: "Create ticket" }).click()
    await expect(page).toHaveURL(/\/tickets\/(?!new$)[a-z0-9]+$/)
    ticket = { url: new URL(page.url()).pathname, code: await ticketCode(page) }
    const row = one<{ title: string; reportedIssue: string }>(`SELECT "title", "reportedIssue" FROM "Ticket" WHERE "ticketCode" = ?`, ticket.code)
    expect(row).toEqual({ title: "Slow or freezing", reportedIssue: "Slow or freezing\nForgot password" })
  })

  test("a reminder is added from the ticket with the template filled in", async ({ page }) => {
    await page.goto(ticket.url)
    const card = page.getByTestId("reminders-card")
    await card.getByRole("button", { name: "+ Remind in…" }).click()
    await card.getByLabel("Reminder template").selectOption({ label: "Tune-up" })
    await expect(card.getByLabel("Reminder message")).toHaveValue(
      `Hi Rae, it's been a while since we serviced your Lenovo. A tune-up keeps it running fast. Call ${SHOP.name} at ${SHOP.phone} to book.`,
    )
    // Nothing is set up to send with yet, and the card says so.
    await expect(card.getByText("No SMS or email is set up in Settings yet. It will wait until it can be sent.")).toBeVisible()
    await card.getByRole("button", { name: "12 months" }).click()
    const done = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname.startsWith("/tickets/"))
    await card.getByRole("button", { name: "Save reminder" }).click()
    expect((await done).ok()).toBe(true)
    await expect(card.getByText("Scheduled")).toBeVisible()

    const r = one<{ dueDate: string; templateId: string; createdBy: string }>(
      `SELECT r."dueDate", r."templateId", r."createdBy" FROM "ServiceReminder" r JOIN "Ticket" t ON t."id" = r."ticketId" WHERE t."ticketCode" = ?`, ticket.code)
    const expected = new Date()
    expected.setFullYear(expected.getFullYear() + 1)
    expect(r.templateId).toBe("tpl-tune-up")
    expect(r.dueDate).toBe(localDate(expected))
  })

  test("nothing is sent while sending is off, even when due", async ({ page }) => {
    write(`UPDATE "ServiceReminder" SET "dueDate" = ? WHERE "ticketId" = (SELECT "id" FROM "Ticket" WHERE "ticketCode" = ?)`, localDate(), ticket.code)
    const body = await cron(page)
    expect(body.skipped).toBe("reminders_enabled is off")
    const r = one<{ sentAt: string | null; attempts: number }>(`SELECT "sentAt", "attempts" FROM "ServiceReminder" WHERE "dueDate" = ?`, localDate())
    expect(r).toEqual({ sentAt: null, attempts: 0 })
  })

  test("with sending on but no channel set up, a due reminder waits", async ({ page }) => {
    await page.goto("/reminders")
    await expect(page.getByText("Automatic sending is off")).toBeVisible()
    await page.getByRole("button", { name: "Turn sending on" }).click()
    await expect(page.getByText("Automatic sending is on")).toBeVisible()

    const body = await cron(page)
    expect(body.serviceReminders).toEqual({ due: 1, sent: 0, failed: 0, unreachable: 1 })
    const r = one<{ sentAt: string | null; attempts: number }>(`SELECT "sentAt", "attempts" FROM "ServiceReminder" WHERE "dueDate" = ?`, localDate())
    expect(r).toEqual({ sentAt: null, attempts: 0 })
  })

  test("once email is set up, the cron sends it once and logs it", async ({ page }) => {
    const smtp = fakeSmtp()
    const port = await smtp.start()
    try {
      for (const [k, v] of [["smtp_host", "127.0.0.1"], ["smtp_port", String(port)], ["smtp_user", "e2e"], ["smtp_pass", "e2e-only"], ["smtp_from", "shop@example.test"]]) {
        write(`INSERT INTO "Setting" ("key", "value") VALUES (?, ?) ON CONFLICT("key") DO UPDATE SET "value" = excluded."value"`, k, v)
      }
      const body = await cron(page)
      expect(body.serviceReminders).toEqual({ due: 1, sent: 1, failed: 0, unreachable: 0 })
      expect(smtp.messages).toHaveLength(1)
      expect(smtp.messages[0]).toContain("rae@example.test")
      expect(smtp.messages[0]).toContain(`A reminder from ${SHOP.name}`)

      const r = one<{ sentVia: string; attempts: number; sent: number }>(
        `SELECT "sentVia", "attempts", "sentAt" IS NOT NULL AS sent FROM "ServiceReminder" WHERE "dueDate" = ?`, localDate())
      expect(r).toEqual({ sentVia: "EMAIL", attempts: 1, sent: 1 })
      const comm = one<{ n: number }>(`SELECT count(*) n FROM "Communication" WHERE "recipient" = 'rae@example.test' AND "status" = 'SENT' AND "ticketId" IS NOT NULL`)
      expect(comm.n).toBe(1)

      // A second run the same day sends nothing more.
      const again = await cron(page)
      expect(again.serviceReminders.sent).toBe(0)
      expect(smtp.messages).toHaveLength(1)
    } finally {
      await smtp.stop()
    }

    await page.goto("/reminders")
    await expect(page.getByTestId("reminder-row").filter({ hasText: "Rae Reminder" }).getByText(/Sent by EMAIL/)).toBeVisible()
  })

  test("a cancelled reminder is never sent", async ({ page }) => {
    await page.goto(ticket.url)
    const card = page.getByTestId("reminders-card")
    await card.getByRole("button", { name: "+ Remind in…" }).click()
    await card.getByLabel("Reminder template").selectOption({ label: "Backup check" })
    let done = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname.startsWith("/tickets/"))
    await card.getByRole("button", { name: "Save reminder" }).click()
    expect((await done).ok()).toBe(true)
    write(`UPDATE "ServiceReminder" SET "dueDate" = ? WHERE "templateId" = 'tpl-backup'`, localDate())

    await page.goto("/reminders")
    const row = page.getByTestId("reminder-row").filter({ hasText: "check your backups" })
    page.once("dialog", (d) => d.accept())
    done = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/reminders")
    await row.getByRole("button", { name: "Cancel" }).click()
    expect((await done).ok()).toBe(true)
    await expect(page.getByTestId("reminder-row").filter({ hasText: "check your backups" }).getByText("Cancelled")).toBeVisible()

    const body = await cron(page)
    expect(body.serviceReminders.due).toBe(0)
  })

  test("common problems are edited on Settings → Forms", async ({ page }) => {
    await page.goto("/settings")
    await page.getByRole("button", { name: "Forms", exact: true }).click()
    await page.getByLabel("New common problem").fill("Screen flicker")
    await page.getByLabel("New common problem").press("Enter")
    await page.getByRole("button", { name: "Screen flicker: staff only" }).click()
    await page.getByRole("button", { name: "Remove Forgot password" }).click()
    const done = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/settings")
    await page.getByRole("button", { name: "Save intake config" }).click()
    expect((await done).ok()).toBe(true)

    const raw = one<{ value: string }>(`SELECT "value" FROM "Setting" WHERE "key" = 'common_problems'`).value
    const list = JSON.parse(raw) as { name: string; public: boolean }[]
    expect(list.at(-1)).toEqual({ name: "Screen flicker", public: true })
    expect(list.some((p) => p.name === "Forgot password")).toBe(false)
  })

  test("turning sending off stops the cron again", async ({ page }) => {
    await page.goto("/reminders")
    await page.getByRole("button", { name: "Turn sending off" }).click()
    await expect(page.getByText("Automatic sending is off")).toBeVisible()
    expect((await cron(page)).skipped).toBe("reminders_enabled is off")
  })
})
