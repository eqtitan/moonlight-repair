import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"
import path from "node:path"
import Database from "better-sqlite3"
import { buildRevisionSnapshot, parseRevisionSnapshot, reissuedPaidState } from "./invoice-reissue"

const now = new Date("2026-11-08T15:00:00Z")

describe("reissuedPaidState", () => {
  it("no payments kept: a fresh draft", () => {
    expect(reissuedPaidState(65.55, 0, null, now)).toEqual({ amountPaid: 0, status: "DRAFT", paidAt: null, overpaid: 0 })
  })
  it("cash kept through the void counts toward the new total", () => {
    expect(reissuedPaidState(65.55, 20, null, now)).toEqual({ amountPaid: 20, status: "PARTIAL", paidAt: null, overpaid: 0 })
  })
  it("kept payments cover it: paid, keeping the original paid date", () => {
    const earlier = new Date("2026-11-01T12:00:00Z")
    expect(reissuedPaidState(50, 50, earlier, now)).toEqual({ amountPaid: 50, status: "PAID", paidAt: earlier, overpaid: 0 })
    expect(reissuedPaidState(50, 50, null, now).paidAt).toBe(now)
  })
  it("a smaller reissue than what was paid: capped, and the extra reported", () => {
    expect(reissuedPaidState(40.1, 65.55, null, now)).toMatchObject({ amountPaid: 40.1, status: "PAID", overpaid: 25.45 })
  })
})

describe("revision snapshot", () => {
  it("keeps the voided invoice's lines, totals and payments", () => {
    const json = buildRevisionSnapshot(
      {
        lineItems: JSON.stringify([{ description: "Fan", qty: 1, unitPrice: 20, taxable: true }]),
        laborCost: 40, subtotal: 60, taxRate: 9.25, taxAmount: 5.55, total: 65.55,
        amountPaid: 10, status: "VOID", notes: "first try", createdAt: new Date("2026-11-07T10:00:00Z"),
      },
      [{ amount: 10, method: "CASH", note: null, createdAt: new Date("2026-11-07T11:00:00Z") }],
    )
    const s = parseRevisionSnapshot(json)!
    expect(s.lineItems).toEqual([{ description: "Fan", qty: 1, unitPrice: 20, taxable: true }])
    expect(s).toMatchObject({ laborCost: 40, total: 65.55, amountPaid: 10, status: "VOID", notes: "first try", createdAt: "2026-11-07T10:00:00.000Z" })
    expect(s.payments).toEqual([{ amount: 10, method: "CASH", note: null, createdAt: "2026-11-07T11:00:00.000Z" }])
  })
  it("bad JSON reads as unavailable, not a crash", () => {
    expect(parseRevisionSnapshot("{")).toBeNull()
    expect(parseRevisionSnapshot("{}")).toBeNull()
  })
})

describe("0.8.4 migration backfill", () => {
  const sql = readFileSync(path.resolve("prisma/migrations/20261111000000_invoice_reissue/migration.sql"), "utf8")
  const backfill = sql.slice(sql.indexOf('INSERT INTO "Payment"'))

  function setup() {
    const db = new Database(":memory:")
    db.exec(`CREATE TABLE "Invoice" ("id" TEXT PRIMARY KEY, "status" TEXT, "total" REAL, "amountPaid" REAL, "paymentMethod" TEXT, "paidAt" DATETIME, "createdAt" DATETIME);
             CREATE TABLE "Payment" ("id" TEXT PRIMARY KEY, "invoiceId" TEXT, "amount" REAL, "method" TEXT, "note" TEXT, "createdAt" DATETIME);`)
    const inv = db.prepare(`INSERT INTO "Invoice" VALUES (?,?,?,?,?,?,?)`)
    inv.run("legacy", "PAID", 38.15, 38.15, "CASH", "2026-06-21T04:53:16.556+00:00", "2026-06-21T04:52:57.821+00:00")
    inv.run("itemized", "PAID", 50, 50, "CASH", "2026-11-01T10:00:00.000+00:00", "2026-11-01T09:00:00.000+00:00")
    inv.run("part", "PARTIAL", 100, 30, null, null, "2026-11-02T09:00:00.000+00:00")
    inv.run("void", "VOID", 20, 20, "CASH", null, "2026-11-03T09:00:00.000+00:00")
    inv.run("draft", "DRAFT", 20, 0, null, null, "2026-11-04T09:00:00.000+00:00")
    const pay = db.prepare(`INSERT INTO "Payment" VALUES (?,?,?,?,?,?)`)
    pay.run("p1", "itemized", 50, "CASH", null, "2026-11-01T10:00:00.000+00:00")
    pay.run("p2", "part", 10, "CHECK", null, "2026-11-02T10:00:00.000+00:00")
    return db
  }

  it("records the missing money once, on the paid day, with the invoice's method", () => {
    const db = setup()
    db.exec(backfill)
    const rows = db.prepare(`SELECT "id", "invoiceId", "amount", "method", "note", "createdAt" FROM "Payment" WHERE "id" LIKE 'backfill-%' ORDER BY "id"`).all()
    expect(rows).toEqual([
      { id: "backfill-legacy", invoiceId: "legacy", amount: 38.15, method: "CASH", note: "Recorded before payments were itemized", createdAt: "2026-06-21T04:53:16.556+00:00" },
      { id: "backfill-part", invoiceId: "part", amount: 20, method: "OTHER", note: "Recorded before payments were itemized", createdAt: "2026-11-02T09:00:00.000+00:00" },
    ])
    // Invoices themselves are untouched.
    expect(db.prepare(`SELECT count(*) AS n FROM "Invoice" WHERE "amountPaid" <> "amountPaid"`).get()).toEqual({ n: 0 })
  })

  it("running it again adds nothing", () => {
    const db = setup()
    db.exec(backfill)
    db.exec(backfill)
    expect(db.prepare(`SELECT count(*) AS n FROM "Payment"`).get()).toEqual({ n: 4 })
  })
})
