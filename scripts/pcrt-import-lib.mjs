// One-time import of a PC Repair Tracker (PCRT) MySQL dump into Moonlight.
//
// PCRT is proprietary: this re-creates its *data* in Moonlight's own shape and
// copies none of its code. Pure functions only (no database, no files), so the
// mapping can be unit-tested; scripts/import-pcrt.mjs does the I/O.
//
// Deliberately NOT imported: money (old invoices/receipts/payments would
// distort today's reports; each ticket gets a "Billed $X" note instead),
// device passwords, card digits, signatures, logs and PCRT users.
import { randomBytes, randomInt } from "node:crypto"

export const ID_PREFIX = "pcrt-"
export const IMPORT_MARKER_KEY = "pcrt_imported_at"

// ── dump parsing ────────────────────────────────────────────────────────────

/** Rows of one table from a phpMyAdmin dump, as {column: string|null}. */
export function parseTable(sql, table) {
  const out = []
  const re = new RegExp("INSERT INTO `" + table + "` \\(([^)]*)\\) VALUES\\s*([\\s\\S]*?);\\r?\\n", "g")
  let m
  while ((m = re.exec(sql))) {
    const cols = m[1].split(",").map((c) => c.trim().replace(/`/g, ""))
    const v = m[2]
    let i = 0
    while (i < v.length) {
      if (v[i] !== "(") { i++; continue }
      i++
      const vals = []
      let cur = "", quoted = false, wasQuoted = false
      for (; i < v.length; i++) {
        const ch = v[i]
        if (quoted) {
          if (ch === "\\") {
            const n = v[++i]
            cur += n === "n" ? "\n" : n === "r" ? "\r" : n === "t" ? "\t" : n === "0" ? "" : n
            continue
          }
          if (ch === "'") { if (v[i + 1] === "'") { cur += "'"; i++; continue } quoted = false; continue }
          cur += ch
          continue
        }
        // The space after the comma before a quoted value isn't part of it.
        if (ch === "'") { quoted = true; wasQuoted = true; cur = ""; continue }
        if (ch === "," || ch === ")") {
          const t = wasQuoted ? cur : cur.trim()
          vals.push(!wasQuoted && t === "NULL" ? null : t)
          cur = ""; wasQuoted = false
          if (ch === ")") { i++; break }
          continue
        }
        cur += ch
      }
      const row = {}
      cols.forEach((c, k) => (row[c] = vals[k] ?? null))
      out.push(row)
    }
  }
  return out
}

export function parseDump(sql) {
  const t = (name) => parseTable(sql, name)
  return {
    owners: t("pc_owner"),
    workOrders: t("pc_wo"),
    receipts: t("receipts"),
    sources: t("custsource"),
  }
}

// ── field cleanup ───────────────────────────────────────────────────────────

const clean = (v) => {
  if (v == null) return ""
  return String(v).replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim()
}

export function phoneDigits(v) {
  let d = String(v ?? "").replace(/\D/g, "")
  if (d.length === 11 && d.startsWith("1")) d = d.slice(1)
  return d.length === 10 ? d : ""
}

export function formatPhone(d) {
  return d ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : null
}

export function cleanEmail(v) {
  const e = clean(v).toLowerCase()
  return /^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/.test(e) ? e : ""
}

/** "Jane Q Public" → first "Jane Q", last "Public". One word → first name only. */
export function splitName(v) {
  const words = clean(v).split(/\s+/).filter(Boolean)
  if (words.length === 0) return null
  if (words.length === 1) return { name: words[0], firstName: words[0], lastName: null }
  return { name: words.join(" "), firstName: words.slice(0, -1).join(" "), lastName: words[words.length - 1] }
}

/** PCRT datetimes are shop-local wall-clock time; "0000-00-00 …" means none. */
export function pcrtDate(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(String(v ?? ""))
  if (!m || m[1] === "0000") return null
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])
  return isNaN(d.getTime()) || d.getFullYear() < 1995 ? null : d
}

/**
 * The zone to read PCRT's wall-clock times in: the one saved in Moonlight,
 * else the process's TZ, else UTC (the same order the app uses).
 */
export function importTimeZone(saved, envTZ) {
  if (saved) {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: saved })
      return saved
    } catch { /* not a zone: fall through */ }
  }
  return envTZ || "UTC"
}

/** " (2015–2019)" for sorted dates, or "" when there are none. */
export function yearRange(dates) {
  if (!dates.length) return ""
  const [first, last] = [dates[0].getFullYear(), dates[dates.length - 1].getFullYear()]
  return first === last ? ` (${first})` : ` (${first}–${last})`
}

/** Moonlight stores DateTime as ISO text with an explicit +00:00 offset. */
export function dbDate(d) {
  return d.toISOString().replace("Z", "+00:00")
}

// Common model families, including common misspellings. A bare
// brand ("HP", "Dell") says nothing about the form factor, so it stays Other.
const TABLET = /\b(kindle|ipad|surface|galaxy tab|nexus 7|tablet)\b/i
const LAPTOP = new RegExp(
  [
    String.raw`\b(laptop|notebook|netbook|inspiron|latitude|thinkpad|ideapad|macbook|powerbook|aspire|satell?ite|vaio|elitebook|probook|chromebook|zenbook|vivobook|toughbook|mini)\b`,
    String.raw`\bpavill?ion\s*(dv|zv)\d*`,
    String.raw`\b(dv|zv)\d{1,4}\b`,
    String.raw`\bg\d{1,2}(-|\b)`,
    String.raw`\bcq6\d\b`,
    String.raw`\bm6-`,
    String.raw`\bhp (2000|6730|beats)`,
    String.raw`\btoshiba (satell?ite|[lpc]\d{3})`,
    String.raw`\bsony (vpc|pcg)`,
    String.raw`\bdell (e1\d{3}|d6\d{2}|n\d{4}|m\d{4}|pp\d+|studio (1[57]\b|1\d{3})|vostro 1\d{3})`,
    String.raw`\bxps\s*1\d\b`,
    String.raw`\bacer \d{4}`,
    String.raw`\basus ([kux]\d|q\d)`,
    String.raw`\blenovo [vg]\d{3}`,
    String.raw`\bgateway (n\d|nv\d)`,
    String.raw`\bsamsung np`,
  ].join("|"),
  "i",
)
const DESKTOP = new RegExp(
  [
    String.raw`\b(desktop|tower|imac|optiplex|all[- ]in[- ]one|aio|precision|dimension|custom|whitebox|server|poweredge|emachines?|gaming pc)\b`,
    String.raw`\bxps\s*(a?\d{3,4})\b`,
    String.raw`\b(sx|gx|dc)\d{3,4}\b`,
    String.raw`\bstudio slim`,
    String.raw`\bvostro 2\d\d`,
    String.raw`\bdell (530|170l)\b`,
    String.raw`\bhp (a\d{4}|d\d{4}|m\d{4}|c\d{3})`,
    String.raw`\bpavill?ion (a\d|p\d|m\d|e\b)`,
    String.raw`\bcq5\d`,
    String.raw`\bgateway (gt|mt|sx)\d|\bgateway \d{3}gm`,
    String.raw`\basus cm`,
    String.raw`\bapple g4$`,
  ].join("|"),
  "i",
)

export function deviceType(make) {
  const m = clean(make)
  if (TABLET.test(m)) return "Tablet"
  if (LAPTOP.test(m)) return "Laptop"
  if (DESKTOP.test(m)) return "Desktop"
  return "Other"
}

// PCRT "how did you hear about us" → Moonlight's seeded sources. Anything
// else maps to Other, with the original wording kept in the customer notes.
const SOURCE_MAP = [
  [/google|search/i, "ref-google"],
  [/word of mouth|referr?al|friend/i, "ref-word-of-mouth"],
  [/existing customer|repeat/i, "ref-repeat"],
  [/drive by|sign/i, "ref-sign"],
  [/facebook/i, "ref-facebook"],
]
export function mapSource(name, existingIds) {
  const n = clean(name)
  if (!n || /^unknown$/i.test(n)) return null
  for (const [re, id] of SOURCE_MAP) if (re.test(n) && existingIds.has(id)) return id
  return existingIds.has("ref-other") ? "ref-other" : null
}

// Same alphabet and shape as src/lib/ticket-code.ts: the code is the secret in
// the public status link, so imported tickets get unguessable codes too.
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
export function ticketCode() {
  let b = ""
  for (let i = 0; i < 10; i++) b += CODE_CHARS[randomInt(CODE_CHARS.length)]
  return `TKT-${b.slice(0, 5)}-${b.slice(5)}`
}

const money = (n) => `$${(Math.round(n * 100) / 100).toFixed(2)}`

// ── the plan ────────────────────────────────────────────────────────────────

/**
 * Turn parsed PCRT tables into rows for Moonlight.
 * `existing.customers`: [{id, phone, email}] already in Moonlight (matched, not duplicated).
 * `existing.referralSourceIds`: Set of ReferralSource ids.
 * `existing.ticketCodes`: Set of codes in use.
 */
export function buildImport(tables, existing, now = new Date()) {
  const report = {
    pcrtComputers: tables.owners.length,
    pcrtWorkOrders: tables.workOrders.length,
    customersNew: 0,
    customersMatchedExisting: 0,
    computersMergedIntoSameCustomer: 0,
    devices: 0,
    tickets: 0,
    notes: 0,
    skipped: {},
    phonesUnusable: 0,
    emailsUnusable: 0,
    devicePasswordsLeftOut: 0,
    deviceTypes: {},
    referral: {},
  }
  const skip = (why) => (report.skipped[why] = (report.skipped[why] || 0) + 1)

  const sourceName = new Map(tables.sources.map((s) => [String(s.custsourceid), clean(s.thesource)]))

  // Existing Moonlight customers by phone / email.
  const existingBy = new Map()
  for (const c of existing.customers) {
    const p = phoneDigits(c.phone)
    if (p) existingBy.set("p:" + p, c.id)
    const e = cleanEmail(c.email)
    if (e) existingBy.set("e:" + e, c.id)
  }

  // Group PCRT computer rows into people: same phone or same email; a row with
  // neither joins a group only on an exact name match.
  const groups = [] // {key set, rows[], name}
  const byKey = new Map()
  const byName = new Map()
  for (const o of tables.owners) {
    const nm = splitName(o.pcname)
    if (!nm) { skip("computer row with no name"); continue }
    const phones = [o.pccellphone, o.pcphone, o.pcworkphone].map(phoneDigits).filter(Boolean)
    const email = cleanEmail(o.pcemail)
    if (!phones.length && clean(o.pccellphone || o.pcphone || o.pcworkphone)) report.phonesUnusable++
    if (!email && clean(o.pcemail)) report.emailsUnusable++
    const keys = [...phones.map((p) => "p:" + p), ...(email ? ["e:" + email] : [])]
    let g = keys.map((k) => byKey.get(k)).find(Boolean)
    if (!g && keys.length === 0) g = byName.get(nm.name.toLowerCase())
    if (!g) { g = { keys: new Set(), rows: [], nm }; groups.push(g) }
    else report.computersMergedIntoSameCustomer++
    g.rows.push(o)
    for (const k of keys) { g.keys.add(k); byKey.set(k, g) }
    if (!byName.has(nm.name.toLowerCase())) byName.set(nm.name.toLowerCase(), g)
  }

  // Work orders per computer, and money billed per work order (notes only).
  const wosByPc = new Map()
  for (const w of tables.workOrders) {
    const k = String(w.pcid)
    if (!wosByPc.has(k)) wosByPc.set(k, [])
    wosByPc.get(k).push(w)
  }
  const billed = new Map() // woid → [{receipt, total}]
  for (const r of tables.receipts) {
    for (const woid of String(r.woid ?? "").split(/[^0-9]+/).filter(Boolean)) {
      if (!billed.has(woid)) billed.set(woid, [])
      billed.get(woid).push({ receipt: r.receipt_id, total: parseFloat(r.grandtotal) || 0 })
    }
  }

  // Undated records (a computer that never had a repair) are dated at the end
  // of the old data, not today, so they don't look like new customers.
  const lastPcrtDate = tables.workOrders.map((w) => pcrtDate(w.dropdate)).filter(Boolean).sort((a, b) => b - a)[0] ?? now

  const usedCodes = new Set(existing.ticketCodes)
  const freshCode = () => { let c; do c = ticketCode(); while (usedCodes.has(c)); usedCodes.add(c); return c }

  const customers = [], devices = [], tickets = [], notes = []
  const seenPcids = new Set()

  for (const g of groups) {
    const first = g.rows[0]
    const allWos = g.rows.flatMap((o) => wosByPc.get(String(o.pcid)) ?? [])
    const dates = allWos.map((w) => pcrtDate(w.dropdate)).filter(Boolean).sort((a, b) => a - b)
    const existingId = [...g.keys].map((k) => existingBy.get(k)).find(Boolean)

    let customerId
    if (existingId) {
      customerId = existingId
      report.customersMatchedExisting++
    } else {
      customerId = `${ID_PREFIX}c-${first.pcid}`
      const phone = [first.pccellphone, first.pcphone, first.pcworkphone, ...g.rows.flatMap((o) => [o.pccellphone, o.pcphone])].map(phoneDigits).find(Boolean)
      const email = g.rows.map((o) => cleanEmail(o.pcemail)).find(Boolean) || null
      const cityLine = [clean(first.pccity), [clean(first.pcstate), clean(first.pczip)].filter(Boolean).join(" ")].filter(Boolean).join(", ")
      const address = [clean(first.pcaddress), clean(first.pcaddress2), cityLine].filter(Boolean).join(", ") || null
      const src = sourceName.get(String(first.custsourceid ?? "")) || ""
      const refId = mapSource(src, existing.referralSourceIds)
      report.referral[refId ?? "none"] = (report.referral[refId ?? "none"] || 0) + 1
      const noteLines = [
        `Imported from PC Repair Tracker${yearRange(dates)}.`,
        clean(first.pccompany) && `Company: ${clean(first.pccompany)}`,
        src && refId === "ref-other" && `How they found us (PCRT): ${src}`,
        ...g.rows.map((o) => clean(o.pcnotes)).filter(Boolean),
      ].filter(Boolean)
      customers.push({
        id: customerId,
        name: g.nm.name,
        firstName: g.nm.firstName,
        lastName: g.nm.lastName,
        phone: formatPhone(phone),
        email,
        address,
        notes: noteLines.join("\n"),
        referralSourceId: refId,
        createdAt: dbDate(dates[0] ?? lastPcrtDate),
      })
      report.customersNew++
    }

    for (const o of g.rows) {
      if (seenPcids.has(String(o.pcid))) { skip("duplicate computer id"); continue }
      seenPcids.add(String(o.pcid))
      const make = clean(o.pcmake)
      const words = make.split(/\s+/).filter(Boolean)
      const type = deviceType(make)
      report.deviceTypes[type] = (report.deviceTypes[type] || 0) + 1
      const specs = [
        clean(o.pcproc) && `CPU ${clean(o.pcproc)}`,
        clean(o.pcram) && `RAM ${clean(o.pcram)}`,
        clean(o.pchd) && `Disk ${clean(o.pchd)}`,
        clean(o.pcos) && `OS ${clean(o.pcos)}`,
      ].filter(Boolean)
      const wos = wosByPc.get(String(o.pcid)) ?? []
      const deviceId = `${ID_PREFIX}d-${o.pcid}`
      const firstDrop = wos.map((w) => pcrtDate(w.dropdate)).filter(Boolean).sort((a, b) => a - b)[0]
      devices.push({
        id: deviceId,
        customerId,
        type,
        brand: words[0] ?? null,
        model: words.length > 1 ? words.slice(1).join(" ") : null,
        serialNumber: clean(o.pcserial) || null,
        conditionNotes: [specs.length && `Specs: ${specs.join(", ")}`, clean(o.pccond) && `Condition: ${clean(o.pccond)}`, clean(o.pcextra)].filter(Boolean).join("\n") || null,
        qrToken: `${ID_PREFIX}${randomBytes(12).toString("hex")}`,
        createdAt: dbDate(firstDrop ?? lastPcrtDate),
      })
      report.devices++

      for (const w of wos) {
        const drop = pcrtDate(w.dropdate) ?? firstDrop ?? lastPcrtDate
        const closed = pcrtDate(w.pickupdate) ?? pcrtDate(w.readydate) ?? drop
        const issue = clean(w.probdesc)
        const titleLine = issue.split("\n")[0] || "Repair"
        if (clean(w.thepass)) report.devicePasswordsLeftOut++
        const ticketId = `${ID_PREFIX}t-${w.woid}`
        tickets.push({
          id: ticketId,
          ticketCode: freshCode(),
          customerId,
          deviceId,
          status: "CLOSED",
          title: titleLine.length > 80 ? titleLine.slice(0, 77) + "…" : titleLine,
          reportedIssue: issue || null,
          createdAt: dbDate(drop),
          updatedAt: dbDate(closed),
          closedAt: dbDate(closed),
        })
        report.tickets++
        const bills = billed.get(String(w.woid)) ?? []
        const billNote = bills.length
          ? ` Billed ${money(bills.reduce((s, b) => s + b.total, 0))} on receipt${bills.length > 1 ? "s" : ""} #${bills.map((b) => b.receipt).join(", #")}.`
          : ""
        const ticketNotes = [
          `Imported from PC Repair Tracker, work order #${w.woid}.${billNote}`,
          clean(w.custnotes) && `Customer notes (PCRT): ${clean(w.custnotes)}`,
          clean(w.technotes) && `Tech notes (PCRT): ${clean(w.technotes)}`,
          clean(w.virusesfound) && `Viruses found (PCRT): ${clean(w.virusesfound)}`,
        ].filter(Boolean)
        ticketNotes.forEach((content, k) => {
          notes.push({ id: `${ID_PREFIX}n-${w.woid}-${k}`, ticketId, content, isInternal: true, createdAt: dbDate(k === 0 ? closed : drop) })
          report.notes++
        })
      }
    }
  }

  // Work orders whose computer row is missing (or was skipped).
  for (const w of tables.workOrders) if (!seenPcids.has(String(w.pcid))) skip("work order for a missing computer")

  return { customers, devices, tickets, notes, report }
}
