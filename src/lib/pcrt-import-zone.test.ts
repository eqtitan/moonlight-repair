// The import script is its own process: it must read PCRT's wall-clock times in
// the zone saved in Moonlight. Run for real against a throwaway database.
import { describe, it, expect, afterAll } from "vitest"
import { execFileSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import Database from "better-sqlite3"
import * as libModule from "../../scripts/pcrt-import-lib.mjs"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const lib: any = libModule
const dir = mkdtempSync(path.join(os.tmpdir(), "moonlight-pcrt-"))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

/** Import the sample into a new database and return every ticket's date. */
function importDates(name: string, savedZone: string | null, envTZ: string) {
  const file = path.join(dir, `${name}.db`)
  const env = { ...process.env, DATABASE_URL: `file:${file}`, TZ: envTZ }
  execFileSync(process.execPath, ["migrate.js"], { env, stdio: "ignore" })
  let db = new Database(file)
  if (savedZone !== null) db.prepare(`INSERT INTO "Setting"("key","value") VALUES ('time_zone', ?)`).run(savedZone)
  db.close()
  execFileSync(process.execPath, ["scripts/import-pcrt.mjs", "e2e/fixtures/pcrt-sample.sql", "--apply", `--db=${file}`], { env, stdio: "ignore" })
  db = new Database(file, { readonly: true })
  const rows = db.prepare(`SELECT "createdAt" FROM "Ticket" ORDER BY "id"`).all() as { createdAt: string }[]
  db.close()
  return rows.map((r) => new Date(r.createdAt).getTime())
}

describe("PCRT import time zone", () => {
  it("prefers the saved zone, then TZ, then UTC", () => {
    expect(lib.importTimeZone("Asia/Tokyo", "America/Chicago")).toBe("Asia/Tokyo")
    expect(lib.importTimeZone("", "America/Chicago")).toBe("America/Chicago")
    expect(lib.importTimeZone("Mars/Olympus", "")).toBe("UTC")
    expect(lib.importTimeZone(undefined, undefined)).toBe("UTC")
  })

  it("reads dates in the saved zone even when the process runs in UTC", () => {
    const utc = importDates("utc", null, "UTC")
    const tokyo = importDates("tokyo", "Asia/Tokyo", "UTC")
    expect(utc).toHaveLength(5)
    // Tokyo is 9 hours ahead of UTC all year: the same wall clock is earlier.
    expect(tokyo).toEqual(utc.map((t) => t - 9 * 3_600_000))
  })
})
