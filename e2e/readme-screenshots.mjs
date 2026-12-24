// Recreates the README screenshots in docs/screenshots.
//
//   npm run build && node e2e/readme-screenshots.mjs
//
// Needs Playwright's browser (npx playwright install chromium), or set
// CHROMIUM_PATH to use another Chromium.
//
// Starts the production build on localhost against a brand-new SQLite database
// in the system temp folder, fills it with invented demo data, captures the
// screens and deletes the database. It never opens an existing database.
// Everyone in here is made up: 555-01xx phone numbers, example.com emails.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { execFileSync, spawn } from "node:child_process"
import { fileURLToPath } from "node:url"
import Database from "better-sqlite3"
import bcrypt from "bcryptjs"
import { chromium } from "@playwright/test"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const OUT = path.join(ROOT, "docs/screenshots")
const PORT = 3110
const BASE_URL = `http://localhost:${PORT}`
const LOGIN = { email: "alex@example.com", password: "demo-password-not-real" }
const TAX_RATE = 8.25

process.env.TZ = "America/New_York"
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "moonlight-screenshots-"))
const dbPath = path.join(tmp, "demo.db")
const env = {
  ...process.env,
  DATABASE_URL: `file:${dbPath}`,
  UPLOADS_DIR: path.join(tmp, "uploads"),
  JWT_SECRET: "screenshots-only-not-a-secret-0123456789",
  NEXTAUTH_URL: BASE_URL,
  CRON_SECRET: "screenshots-only",
}

const HOUR = 3_600_000
const DAY = 24 * HOUR
const ago = (ms) => new Date(Date.now() - ms).toISOString()
/** Shop-local YYYY-MM-DD, `days` from today. */
const localDate = (days) => {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

/** An estimated-ready date, moved off Sunday. */
const readyDate = (days) => {
  const date = localDate(days)
  return new Date(`${date}T00:00:00Z`).getUTCDay() === 0 ? localDate(days + 1) : date
}

function seed() {
  execFileSync(process.execPath, ["migrate.js"], { cwd: ROOT, env, stdio: "ignore" })
  const db = new Database(dbPath)
  const insert = (table, row) => {
    const cols = Object.keys(row)
    db.prepare(`INSERT INTO "${table}" (${cols.map((c) => `"${c}"`).join(",")}) VALUES (${cols.map(() => "?").join(",")})`)
      .run(Object.values(row))
  }

  const passwordHash = bcrypt.hashSync(LOGIN.password, 10)
  const settings = {
    admin_password_hash: passwordHash,
    business_name: "Riverside Repair",
    business_phone: "555-555-0100",
    tax_rate_default: String(TAX_RATE),
    warranty_days_default: "90",
  }
  for (const [key, value] of Object.entries(settings)) {
    db.prepare(`INSERT INTO "Setting"("key","value") VALUES(?,?) ON CONFLICT("key") DO UPDATE SET "value"=excluded."value"`).run(key, value)
  }

  // Alex takes the screenshots: a manager sees every screen, without the owner's setup checklist.
  for (const [id, name, role] of [["sam", "Sam Porter", "TECH"], ["alex", "Alex Kim", "MANAGER"]]) {
    insert("Technician", { id, name, email: `${id}@example.com`, passwordHash, role, active: 1, createdAt: ago(300 * DAY) })
  }

  // [id, name, sku, price, cost, on hand, low-stock threshold, description]
  const parts = [
    ["ssd1", "1TB NVMe SSD", "SSD-NV-1TB", 109, 68, 6, 2, "M.2 2280, PCIe 4.0"],
    ["ssd2", "500GB SATA SSD", "SSD-SA-500", 64, 38, 9, 3, "2.5 inch"],
    ["ram", "16GB DDR4 laptop RAM", "RAM-D4-16S", 54, 31, 2, 2, "SO-DIMM, 3200 MHz"],
    ["battery", "Laptop battery, 56 Wh", "BAT-LT-56", 89, 47, 4, 2, null],
    ["screen", "15.6 inch laptop screen", "LCD-156-FHD", 119, 72, 1, 2, "1080p, 30-pin"],
    ["charger", "65W USB-C charger", "CHG-C-65", 39, 18, 12, 4, null],
    ["cable", "USB-C cable, 6 ft", "CBL-CC-6", 14, 4, 23, 8, null],
    ["paste", "Thermal paste, 4 g", "TP-4G", 9, 4, 7, 3, null],
    ["mouse", "Wireless mouse", "MSE-WL", 24, 11, 8, 3, null],
  ]
  for (const [id, name, sku, sellPrice, costPrice, quantityOnHand, lowStockThreshold, description] of parts) {
    insert("Part", { id, kind: "PART", name, sku, description, sellPrice, costPrice, quantityOnHand, lowStockThreshold, createdAt: ago(200 * DAY) })
  }
  const services = [
    ["labor", "Bench labor", 75, "HOURLY", null],
    ["transfer", "Data transfer", 60, "FLAT", "Files, photos and bookmarks to a new drive"],
    ["tuneup", "Tune-up and cleaning", 80, "FLAT", "Dust out, updates, startup check"],
  ]
  for (const [id, name, sellPrice, rateType, description] of services) {
    insert("Part", { id, kind: "SERVICE", name, description, sellPrice, rateType, createdAt: ago(200 * DAY) })
  }

  const people = [
    ["c1", "Jordan", "Avery"], ["c2", "Priya", "Nolan"], ["c3", "Casey", "Whitlock"], ["c4", "Morgan", "Ellis"],
    ["c5", "Riley", "Tran"], ["c6", "Taylor", "Brooks"], ["c7", "Devon", "Marsh"], ["c8", "Jamie", "Castillo"],
  ]
  people.forEach(([id, firstName, lastName], i) => insert("Customer", {
    id, firstName, lastName, name: `${firstName} ${lastName}`, phone: `555-555-01${11 + i}`,
    email: `${firstName}.${lastName}@example.com`.toLowerCase(), createdAt: ago((120 - i * 10) * DAY),
  }))

  // Active tickets. `idle` is how long ago the ticket was last touched.
  const tickets = [
    { id: "t1", code: "TKT-7K4MQ-R2XWD", customerId: "c1", device: ["Laptop", "Dell", "XPS 15"], title: "Slow startup and freezing", status: "IN_REPAIR", tech: "sam", bench: "bench-1", age: 2 * DAY, idle: 0.5 * HOUR, eta: 1 },
    { id: "t2", code: "TKT-N8PVC-3HJTA", customerId: "c2", device: ["Laptop", "Lenovo", "ThinkPad T14"], title: "Cracked screen", status: "QUOTE_SENT", tech: "alex", bench: "bench-shelf-a", age: 26 * HOUR, idle: 2 * HOUR, eta: 4 },
    { id: "t3", code: "TKT-W5DRX-9QKBF", customerId: "c3", device: ["Desktop", "HP", "Pavilion TP01"], title: "Won't power on", status: "DIAGNOSE", tech: "sam", bench: "bench-2", age: 20 * HOUR, idle: 3 * HOUR },
    { id: "t4", code: "TKT-C2TGY-6MVEP", customerId: "c4", device: ["Laptop", "Apple", "MacBook Air"], title: "Battery replacement", status: "READY", tech: "alex", bench: "bench-ready", age: 3 * DAY, idle: 5 * HOUR },
    { id: "t5", code: "TKT-J9FAB-4WNKR", customerId: "c5", device: ["Laptop", "Acer", "Aspire 5"], title: "Upgrade to 1TB drive", status: "APPROVED", tech: "sam", bench: "bench-shelf-a", age: 2 * DAY, idle: 8 * HOUR },
    { id: "t6", code: "TKT-H3XQD-8PCTM", customerId: "c6", device: ["Desktop", "Custom", "Gaming PC"], title: "Overheating under load", status: "INTAKE", tech: null, bench: "bench-shelf-a", age: 10 * HOUR, idle: 10 * HOUR },
    { id: "t7", code: "TKT-E6RKW-2VDGN", customerId: "c7", device: ["Laptop", "ASUS", "VivoBook 14"], title: "Keyboard not responding", status: "APPROVED", tech: "alex", bench: "bench-parts", age: 9 * DAY, idle: 6 * DAY },
  ]
  const extra = {
    t1: {
      reportedIssue: "Takes about ten minutes to start and freezes with a few browser tabs open. Needs all photos kept.",
      conditionNotes: "Light scratches on the lid. Charger included.",
      diagnosis: "The original drive is failing its health check. Memory and battery test fine.\nRecommend a new SSD and moving everything across.",
      createdAt: new Date(`${localDate(-2)}T10:20:00`).toISOString(), // shown on the page, so keep it in shop hours
      laborMinutes: 45, authSignedAt: ago(2 * DAY),
    },
    t2: {
      reportedIssue: "Dropped it. The left half of the screen is black.",
      diagnosis: "The screen panel is cracked. The lid, hinges and video cable are fine, so only the panel needs replacing.",
    },
  }
  for (const t of tickets) {
    const [type, brand, model] = t.device
    insert("Device", { id: `d-${t.id}`, customerId: t.customerId, type, brand, model, serialNumber: `DEMO-${t.id.toUpperCase()}`, qrToken: `demo-qr-${t.id}`, createdAt: ago(t.age) })
    insert("Ticket", {
      id: t.id, ticketCode: t.code, customerId: t.customerId, deviceId: `d-${t.id}`, assignedToId: t.tech, benchId: t.bench,
      status: t.status, title: t.title, warrantyDays: 90, createdAt: ago(t.age), updatedAt: ago(t.idle),
      estimatedCompletionDate: t.eta ? `${readyDate(t.eta)}T00:00:00.000Z` : null, ...extra[t.id],
    })
  }
  const line = (ticketId, partId, price, quantity = 1, stockCommitted = 0) =>
    insert("TicketPart", { id: `${ticketId}-${partId}`, ticketId, partId, quantity, unitPriceAtSale: price, stockCommitted })
  line("t1", "ssd1", 109, 1, 1)
  line("t1", "transfer", 60)
  line("t2", "screen", 119)
  line("t2", "labor", 75)

  const checklist = [["Powers on and charges", 1], ["Drive health", 1, "Failing: reallocated sectors"], ["Memory test", 1], ["Battery health", 1, "91%"], ["Wi-Fi and ports", 0]]
  checklist.forEach(([label, checked, note], i) =>
    insert("TicketChecklistItem", { id: `cl${i}`, ticketId: "t1", label, checked, note: note ?? null, sortOrder: i, createdAt: ago(DAY) }))
  insert("TicketNote", { id: "n1", ticketId: "t1", content: "Old drive copied without errors. Installing the new one now.", isInternal: 1, createdAt: ago(HOUR) })
  insert("TicketNote", { id: "n2", ticketId: "t1", content: "Your files are safely backed up and the new drive is going in today.", isInternal: 0, createdAt: ago(0.5 * HOUR) })

  // Shop board
  insert("StickyNote", { id: "s1", body: "Call Morgan: MacBook is ready", kind: "PICKUP", dueDate: localDate(0), ticketId: "t4", customerId: "c4", assignedToId: "alex", createdBy: "Owner", createdAt: ago(4 * HOUR) })
  insert("StickyNote", { id: "s2", body: "Order a VivoBook 14 keyboard", kind: "ORDER", dueDate: localDate(1), ticketId: "t7", customerId: "c7", assignedToId: "alex", createdBy: "Owner", createdAt: ago(6 * HOUR) })

  // Finished repairs, so the revenue cards have something to add up. One is
  // paid right now to count for today whatever time this runs.
  const finished = [["c8", "Tune-up", "tuneup", 80, 0], ["c3", "Data transfer", "transfer", 60, 1], ["c8", "New SSD", "ssd2", 64, 2], ["c6", "Tune-up", "tuneup", 80, 4]]
  finished.forEach(([customerId, title, partId, price, days], i) => {
    const id = `done${i}`
    const tax = Math.round(price * TAX_RATE) / 100
    const total = price + tax
    insert("Ticket", { id, ticketCode: `TKT-DEM0${i}-DONE${i}`, customerId, status: "CLOSED", title, createdAt: ago((days + 2) * DAY), updatedAt: ago(days * DAY), closedAt: ago(days * DAY) })
    insert("Invoice", {
      id: `inv${i}`, ticketId: id, lineItems: JSON.stringify([{ partId, description: title, qty: 1, unitPrice: price, taxable: true }]),
      subtotal: price, taxRate: TAX_RATE, taxAmount: tax, total, amountPaid: total, status: "PAID", paymentMethod: "CASH",
      createdAt: ago(days * DAY), paidAt: ago(days * DAY),
    })
    insert("Payment", { id: `pay${i}`, invoiceId: `inv${i}`, amount: total, method: "CASH", createdAt: ago(days * DAY) })
  })
  db.close()
}

const isUp = () => fetch(`${BASE_URL}/api/version`).then((r) => r.ok, () => false)

async function startServer() {
  // Something else on this port would be photographed instead of the demo.
  if (await isUp()) throw new Error(`Port ${PORT} is already in use. Stop what is running there first.`)
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT), "-H", "localhost"], { cwd: ROOT, env, stdio: ["ignore", "ignore", "inherit"] })
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null) throw new Error("The app didn't start. Run `npm run build` first.")
    if (await isUp()) return server
    await new Promise((r) => setTimeout(r, 500))
  }
  server.kill()
  throw new Error("The app didn't answer within a minute.")
}

async function capture(browser) {
  const newContext = () => browser.newContext({ deviceScaleFactor: 2, timezoneId: process.env.TZ, locale: "en-US", colorScheme: "dark" })
  const shoot = async (page, name) => {
    await page.evaluate(() => document.fonts.ready)
    await page.mouse.move(0, 0)
    await page.screenshot({ path: path.join(OUT, `${name}.png`), animations: "disabled", caret: "hide" })
    console.log(`docs/screenshots/${name}.png`)
  }
  const open = async (page, url, heading, size) => {
    await page.setViewportSize(size)
    const res = await page.goto(BASE_URL + url, { waitUntil: "networkidle" })
    if (!res.ok()) throw new Error(`${url} answered ${res.status()}`)
    await page.getByRole("heading", { name: heading, exact: true }).waitFor()
  }

  const staff = await (await newContext()).newPage()
  await staff.goto(`${BASE_URL}/login`)
  await staff.locator('input[name="email"]').fill(LOGIN.email)
  await staff.locator('input[name="password"]').fill(LOGIN.password)
  await staff.getByRole("button", { name: /sign in/i }).click()
  await staff.waitForURL(`${BASE_URL}/`)

  await open(staff, "/", "Dashboard", { width: 1280, height: 900 })
  await shoot(staff, "dashboard")

  await open(staff, "/tickets/t1", "Slow startup and freezing", { width: 1280, height: 960 })
  await shoot(staff, "ticket")

  await open(staff, "/inventory", "Catalog", { width: 1280, height: 900 })
  await shoot(staff, "inventory")

  // A filled cart; the sale is never submitted.
  await open(staff, "/pos", "Retail Sale", { width: 1280, height: 900 })
  for (const item of ["65W USB-C charger", "USB-C cable, 6 ft", "Wireless mouse"]) {
    await staff.getByPlaceholder("Search parts & services…").fill(item)
    await staff.getByText(item, { exact: true }).click()
    await staff.getByRole("button", { name: "Add", exact: true }).click()
    await staff.getByText(`${item} ×1`).waitFor()
  }
  await shoot(staff, "checkout")

  // What the customer sees: a separate visitor with no staff session.
  const customer = await (await newContext()).newPage()
  await open(customer, "/status/TKT-N8PVC-3HJTA", "Repair Status", { width: 640, height: 856 })
  await shoot(customer, "customer-status")
}

let server
let browser
try {
  seed()
  server = await startServer()
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  fs.mkdirSync(OUT, { recursive: true })
  await capture(browser)
} finally {
  await browser?.close()
  if (server && server.exitCode === null) {
    server.kill()
    await new Promise((r) => server.once("exit", r))
  }
  fs.rmSync(tmp, { recursive: true, force: true })
}
