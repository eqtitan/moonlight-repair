#!/usr/bin/env node
// One-time PC Repair Tracker import. Run inside the Moonlight container:
//
//   node scripts/import-pcrt.mjs /data/import/pcrt.sql            dry run: counts only, changes nothing
//   node scripts/import-pcrt.mjs /data/import/pcrt.sql --apply    import, in one transaction
//   node scripts/import-pcrt.mjs --undo                            remove everything the import added
//
// Output is counts and ids only: never names, phone numbers or emails.
// Take a snapshot first (deploy.ps1-style backup); --undo is the quick way back.
import fs from "node:fs"
import Database from "better-sqlite3"
import { parseDump, buildImport, importTimeZone, ID_PREFIX, IMPORT_MARKER_KEY } from "./pcrt-import-lib.mjs"

const args = process.argv.slice(2)
const flag = (f) => args.includes(f)
const dbPath = (args.find((a) => a.startsWith("--db=")) ?? "").slice(5) || (process.env.DATABASE_URL ?? "file:/data/bench.db").replace(/^file:/, "")
const dumpPath = args.find((a) => !a.startsWith("--"))
const mode = flag("--undo") ? "undo" : flag("--apply") ? "apply" : "dry-run"

function fail(msg) {
  console.error(`import-pcrt: ${msg}`)
  process.exit(1)
}

const db = new Database(dbPath, { fileMustExist: true, readonly: mode === "dry-run" })
db.pragma("busy_timeout = 5000")
const marker = db.prepare(`SELECT "value" FROM "Setting" WHERE "key" = ?`).get(IMPORT_MARKER_KEY)

if (mode === "undo") {
  const like = `${ID_PREFIX}%`
  // Anything created in Moonlight since, that hangs off an imported customer or
  // device, would be deleted with it: refuse rather than lose real work.
  const later = {
    tickets: db.prepare(`SELECT count(*) n FROM "Ticket" WHERE "id" NOT LIKE ? AND ("customerId" LIKE ? OR "deviceId" LIKE ?)`).get(like, like, like).n,
    devices: db.prepare(`SELECT count(*) n FROM "Device" WHERE "id" NOT LIKE ? AND "customerId" LIKE ?`).get(like, like).n,
    notesOnImportedTickets: db.prepare(`SELECT count(*) n FROM "TicketNote" WHERE "id" NOT LIKE ? AND "ticketId" LIKE ?`).get(like, like).n,
    appointments: db.prepare(`SELECT count(*) n FROM "Appointment" WHERE "customerId" LIKE ?`).get(like).n,
    retailSales: db.prepare(`SELECT count(*) n FROM "RetailSale" WHERE "customerId" LIKE ?`).get(like).n,
    reminders: db.prepare(`SELECT count(*) n FROM "ServiceReminder" WHERE "customerId" LIKE ?`).get(like).n,
  }
  const blocking = Object.entries(later).filter(([, n]) => n > 0)
  if (blocking.length && !flag("--force")) {
    fail(`refusing to undo: records added since the import belong to imported customers (${blocking.map(([k, n]) => `${k} ${n}`).join(", ")}). Restore the pre-import snapshot instead, or pass --force to delete them too.`)
  }
  const result = db.transaction(() => {
    db.pragma("foreign_keys = ON")
    const n = {}
    n.notes = db.prepare(`DELETE FROM "TicketNote" WHERE "id" LIKE ? OR "ticketId" LIKE ?`).run(like, like).changes
    n.tickets = db.prepare(`DELETE FROM "Ticket" WHERE "id" LIKE ?`).run(like).changes
    n.devices = db.prepare(`DELETE FROM "Device" WHERE "id" LIKE ?`).run(like).changes
    n.customers = db.prepare(`DELETE FROM "Customer" WHERE "id" LIKE ?`).run(like).changes
    n.marker = db.prepare(`DELETE FROM "Setting" WHERE "key" = ?`).run(IMPORT_MARKER_KEY).changes
    return n
  })()
  console.log(JSON.stringify({ mode, removed: result }, null, 2))
  process.exit(0)
}

if (!dumpPath) fail("give the path to the PCRT .sql dump")
if (!fs.existsSync(dumpPath)) fail(`no such file: ${dumpPath}`)
if (marker && mode === "apply") fail(`already imported (${marker.value}); run --undo first to import again`)

const tables = parseDump(fs.readFileSync(dumpPath, "latin1"))
if (!tables.owners.length || !tables.workOrders.length) fail("the dump has no pc_owner or pc_wo rows; is this a PCRT dump?")

const existing = {
  customers: db.prepare(`SELECT "id", "phone", "email" FROM "Customer" WHERE "id" NOT LIKE ?`).all(`${ID_PREFIX}%`),
  referralSourceIds: new Set(db.prepare(`SELECT "id" FROM "ReferralSource" WHERE "active" = 1`).all().map((r) => r.id)),
  ticketCodes: new Set(db.prepare(`SELECT "ticketCode" FROM "Ticket"`).all().map((r) => r.ticketCode)),
}
// This script is its own process, so it applies the shop's saved zone itself
// before any date is read; otherwise imported dates shift.
const savedZone = db.prepare(`SELECT "value" FROM "Setting" WHERE "key" = 'time_zone'`).get()
process.env.TZ = importTimeZone(savedZone?.value, process.env.TZ)
const plan = buildImport(tables, existing)

if (mode === "dry-run") {
  console.log(JSON.stringify({ mode, alreadyImported: marker?.value ?? null, report: plan.report }, null, 2))
  process.exit(0)
}

const ins = {
  customer: db.prepare(`INSERT INTO "Customer" ("id","name","firstName","lastName","phone","email","address","notes","referralSourceId","smsOptIn","createdAt") VALUES (@id,@name,@firstName,@lastName,@phone,@email,@address,@notes,@referralSourceId,0,@createdAt)`),
  device: db.prepare(`INSERT INTO "Device" ("id","customerId","type","brand","model","serialNumber","conditionNotes","qrToken","createdAt") VALUES (@id,@customerId,@type,@brand,@model,@serialNumber,@conditionNotes,@qrToken,@createdAt)`),
  ticket: db.prepare(`INSERT INTO "Ticket" ("id","ticketCode","customerId","deviceId","status","title","reportedIssue","createdAt","updatedAt","closedAt") VALUES (@id,@ticketCode,@customerId,@deviceId,@status,@title,@reportedIssue,@createdAt,@updatedAt,@closedAt)`),
  note: db.prepare(`INSERT INTO "TicketNote" ("id","ticketId","content","isInternal","createdAt") VALUES (@id,@ticketId,@content,1,@createdAt)`),
  marker: db.prepare(`INSERT INTO "Setting" ("key","value") VALUES (?, ?) ON CONFLICT("key") DO UPDATE SET "value" = excluded."value"`),
}
db.transaction(() => {
  db.pragma("foreign_keys = ON")
  for (const c of plan.customers) ins.customer.run(c)
  for (const d of plan.devices) ins.device.run(d)
  for (const t of plan.tickets) ins.ticket.run(t)
  for (const n of plan.notes) ins.note.run(n)
  ins.marker.run(IMPORT_MARKER_KEY, JSON.stringify({ at: new Date().toISOString(), customers: plan.customers.length, devices: plan.devices.length, tickets: plan.tickets.length }))
})()
console.log(JSON.stringify({ mode, imported: { customers: plan.customers.length, devices: plan.devices.length, tickets: plan.tickets.length, notes: plan.notes.length }, report: plan.report }, null, 2))
