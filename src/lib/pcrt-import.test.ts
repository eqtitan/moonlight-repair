import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"
import path from "node:path"
import * as libModule from "../../scripts/pcrt-import-lib.mjs"

// The script is plain JavaScript; the test checks its output, not its types.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const lib: any = libModule

const sql = readFileSync(path.resolve("e2e/fixtures/pcrt-sample.sql"), "latin1")
const existingNone = { customers: [], referralSourceIds: new Set(["ref-google", "ref-facebook", "ref-word-of-mouth", "ref-repeat", "ref-sign", "ref-other"]), ticketCodes: new Set<string>() }

describe("parsing a PCRT dump", () => {
  const t = lib.parseDump(sql)
  it("reads every row, with MySQL escapes undone", () => {
    expect([t.owners.length, t.workOrders.length, t.receipts.length, t.sources.length]).toEqual([5, 6, 3, 4])
    expect(t.owners.find((o: { pcid: string }) => o.pcid === "103").pcnotes).toBe(`It's a "quoted" note`)
    expect(t.workOrders[0].probdesc).toBe("Runs slow, pop-ups\r\nwants data kept")
  })
})

describe("cleanup helpers", () => {
  it("phones: 10 digits, a leading 1 dropped, anything else unusable", () => {
    expect(lib.phoneDigits("1-212-555-0101")).toBe("2125550101")
    expect(lib.phoneDigits("212.555.0102")).toBe("2125550102")
    expect(lib.phoneDigits("555-0102")).toBe("")
    expect(lib.formatPhone("2125550101")).toBe("(212) 555-0101")
  })
  it("names split into first and last", () => {
    expect(lib.splitName(" Pat  Example Jr ")).toEqual({ name: "Pat Example Jr", firstName: "Pat Example", lastName: "Jr" })
    expect(lib.splitName("Solo")).toEqual({ name: "Solo", firstName: "Solo", lastName: null })
    expect(lib.splitName("  ")).toBeNull()
  })
  it("dates: shop-local wall clock; zero dates are none", () => {
    expect(lib.pcrtDate("2013-03-04 10:15:00")).toEqual(new Date(2013, 2, 4, 10, 15, 0))
    expect(lib.pcrtDate("0000-00-00 00:00:00")).toBeNull()
    expect(lib.dbDate(new Date(Date.UTC(2013, 2, 4, 15, 15)))).toBe("2013-03-04T15:15:00.000+00:00")
  })
  it("device types from the make/model text", () => {
    expect(lib.deviceType("Toshiba Satelite C655")).toBe("Laptop")
    expect(lib.deviceType("hp dv6")).toBe("Laptop")
    expect(lib.deviceType("Dell Optiplex 755")).toBe("Desktop")
    expect(lib.deviceType("Custom whitebox")).toBe("Desktop")
    expect(lib.deviceType("Kindle Fire")).toBe("Tablet")
    expect(lib.deviceType("HP")).toBe("Other")
  })
  it("ticket codes look like Moonlight's and are random", () => {
    const a = lib.ticketCode(), b = lib.ticketCode()
    expect(a).toMatch(/^TKT-[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/)
    expect(a).not.toBe(b)
  })
})

describe("building the import", () => {
  const plan = lib.buildImport(lib.parseDump(sql), existingNone, new Date("2026-11-12T12:00:00Z"))
  type Row = Record<string, unknown>
  const cust = (pcid: number) => plan.customers.find((c: Row) => c.id === `pcrt-c-${pcid}`)

  it("one customer per person: two computers with the same phone merge", () => {
    expect(plan.customers.map((c: Row) => c.id)).toEqual(["pcrt-c-101", "pcrt-c-103", "pcrt-c-104"])
    expect(plan.report).toMatchObject({ customersNew: 3, computersMergedIntoSameCustomer: 1, devices: 4, tickets: 5 })
    expect(plan.devices.filter((d: Row) => d.customerId === "pcrt-c-101").map((d: Row) => d.id)).toEqual(["pcrt-d-101", "pcrt-d-102"])
  })

  it("customer fields: name, phone, email, address, notes, referral", () => {
    expect(cust(101)).toMatchObject({ name: "Testy McTestface", firstName: "Testy", lastName: "McTestface", phone: "(212) 555-0101", email: "testy@example.com", referralSourceId: "ref-google" })
    expect(cust(101).notes).toContain("Imported from PC Repair Tracker (2012–2014).")
    expect(cust(101).createdAt).toBe(lib.dbDate(new Date(2012, 7, 1, 11, 0, 0))) // earliest repair, on either computer
    expect(cust(103)).toMatchObject({ phone: "(212) 555-0102", email: null, address: "2 Fake Ave, Apt 3, Faketown, NY 10001", referralSourceId: "ref-other" })
    expect(cust(103).notes).toContain("Company: Example Widgets LLC")
    expect(cust(103).notes).toContain("How they found us (PCRT): Phone Book")
    expect(cust(104)).toMatchObject({ phone: null, referralSourceId: null })
  })

  it("devices keep make, serial and specs; no passwords", () => {
    const d = plan.devices.find((x: Row) => x.id === "pcrt-d-101")
    expect(d).toMatchObject({ type: "Laptop", brand: "Toshiba", model: "Satelite C655", serialNumber: "SN-T-1" })
    expect(d.conditionNotes).toBe("Specs: CPU Core i3, RAM 4GB, Disk 500GB, OS Windows 7\nCondition: Scuffed lid")
    expect(JSON.stringify(plan)).not.toContain("hunter2")
    expect(JSON.stringify(plan)).not.toContain("letmein")
    expect(plan.report.devicePasswordsLeftOut).toBe(2)
  })

  it("repairs become closed tickets with their own dates and notes", () => {
    const t1 = plan.tickets.find((t: Row) => t.id === "pcrt-t-1")
    expect(t1).toMatchObject({ status: "CLOSED", title: "Runs slow, pop-ups", reportedIssue: "Runs slow, pop-ups\nwants data kept", deviceId: "pcrt-d-101", customerId: "pcrt-c-101" })
    expect(t1.createdAt).toBe(lib.dbDate(new Date(2013, 2, 4, 10, 15)))
    expect(t1.closedAt).toBe(lib.dbDate(new Date(2013, 2, 6, 16, 30)))
    // No pick-up date: closed when it was ready.
    expect(plan.tickets.find((t: Row) => t.id === "pcrt-t-2").closedAt).toBe(lib.dbDate(new Date(2014, 0, 12, 15, 0)))
    const n1 = plan.notes.filter((n: Row) => n.ticketId === "pcrt-t-1").map((n: Row) => n.content)
    expect(n1).toEqual([
      "Imported from PC Repair Tracker, work order #1. Billed $114.99 on receipts #501, #502.",
      "Customer notes (PCRT): Call when done",
      "Tech notes (PCRT): Removed malware, updated",
      "Viruses found (PCRT): Trojan.Fake",
    ])
    expect(plan.notes.find((n: Row) => n.ticketId === "pcrt-t-3").content).toContain("Billed $120.50 on receipt #503.")
    expect(plan.report.notes).toBe(9)
  })

  it("every code is fresh and unique; nobody is opted in to texts", () => {
    const codes = plan.tickets.map((t: Row) => t.ticketCode)
    expect(new Set(codes).size).toBe(codes.length)
    expect(plan.customers.every((c: Row) => !("smsOptIn" in c))).toBe(true) // the script inserts smsOptIn = 0
  })

  it("skips what it can't place, and says why", () => {
    expect(plan.report.skipped).toEqual({ "computer row with no name": 1, "work order for a missing computer": 1 })
    expect(plan.report.emailsUnusable).toBe(1)
  })

  it("every imported id is prefixed, so the import can be removed as a whole", () => {
    const ids = [...plan.customers, ...plan.devices, ...plan.tickets, ...plan.notes].map((r: Row) => String(r.id))
    expect(ids.every((id) => id.startsWith("pcrt-"))).toBe(true)
  })
})

describe("matching people already in Moonlight", () => {
  it("attaches to the existing customer instead of creating one", () => {
    const plan = lib.buildImport(lib.parseDump(sql), { ...existingNone, customers: [{ id: "live-1", phone: "212-555-0101", email: null }] })
    expect(plan.customers.map((c: { id: string }) => c.id)).toEqual(["pcrt-c-103", "pcrt-c-104"])
    expect(plan.report.customersMatchedExisting).toBe(1)
    expect(plan.devices.filter((d: { customerId: string }) => d.customerId === "live-1")).toHaveLength(2)
  })
})
