import { describe, it, expect } from "vitest"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import Database from "better-sqlite3"

// Every field in schema.prisma must have a database column of a matching
// type after the real migration chain runs. Prisma's SQLite adapter reads by
// the column's declared type, so a Float field on an INTEGER column silently
// loses its fraction: that's how hourly labor billed 1.5 h as 1 h until
// 20261106000000_ticket_part_quantity_real.
const COLUMN_TYPE: Record<string, RegExp> = {
  Float: /REAL|DOUBLE|FLOAT|NUMERIC|DECIMAL/i,
  Int: /INT/i,
  Boolean: /BOOL|INT/i,
  DateTime: /DATE|TIME|TEXT/i,
  String: /TEXT|CHAR/i,
}

describe("schema.prisma vs the migrated database", () => {
  it("every scalar field has a column of a matching type", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "moonlight-schema-"))
    const dbPath = path.join(dir, "schema.db")
    try {
      execFileSync(process.execPath, ["migrate.js"], { env: { ...process.env, DATABASE_URL: `file:${dbPath}` }, stdio: "pipe" })
      const db = new Database(dbPath, { readonly: true })
      const schema = fs.readFileSync("prisma/schema.prisma", "utf8")
      const problems: string[] = []
      let model: string | null = null
      let checked = 0
      for (const line of schema.split("\n")) {
        const start = line.match(/^model (\w+) \{/)
        if (start) { model = start[1]; continue }
        if (line.startsWith("}")) { model = null; continue }
        const field = model && line.match(/^\s+(\w+)\s+(Float|Int|Boolean|DateTime|String)\??(\s|$)/)
        if (!field) continue
        checked++
        const col = db.prepare(`SELECT type FROM pragma_table_info(?) WHERE name = ?`).get(model, field[1]) as { type: string } | undefined
        if (!col) problems.push(`${model}.${field[1]}: no column`)
        else if (!COLUMN_TYPE[field[2]].test(col.type)) problems.push(`${model}.${field[1]}: schema ${field[2]}, column ${col.type}`)
      }
      db.close()
      expect(checked).toBeGreaterThan(100)
      expect(problems).toEqual([])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
