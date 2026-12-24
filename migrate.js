#!/usr/bin/env node
// Lightweight SQLite migration runner — replaces `prisma migrate deploy` in the runner image.
// Uses only better-sqlite3 and Node built-ins (no Prisma CLI required at runtime).
const Database = require("better-sqlite3")
const fs = require("fs")
const path = require("path")
const crypto = require("crypto")

const dbUrl = process.env.DATABASE_URL || "file:/data/bench.db"
const dbPath = dbUrl.replace(/^file:/, "")

// Ensure the data directory exists
const dbDir = path.dirname(dbPath)
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true })

const db = new Database(dbPath)
db.pragma("journal_mode = WAL")

// Create Prisma-compatible migration tracking table
db.exec(`CREATE TABLE IF NOT EXISTS _prisma_migrations (
  id                    TEXT PRIMARY KEY,
  checksum              TEXT NOT NULL,
  finished_at           DATETIME,
  migration_name        TEXT NOT NULL,
  logs                  TEXT,
  rolled_back_at        DATETIME,
  started_at            DATETIME NOT NULL DEFAULT current_timestamp,
  applied_steps_count   INTEGER NOT NULL DEFAULT 0
)`)

const migrationsDir = path.join(__dirname, "prisma", "migrations")
if (!fs.existsSync(migrationsDir)) {
  console.log("No migrations directory found, skipping.")
  db.close()
  process.exit(0)
}

const migrations = fs.readdirSync(migrationsDir)
  .filter((d) => fs.existsSync(path.join(migrationsDir, d, "migration.sql")))
  .sort()

const applied = db.prepare("SELECT migration_name FROM _prisma_migrations WHERE rolled_back_at IS NULL").all().map((r) => r.migration_name)

let count = 0
for (const name of migrations) {
  if (applied.includes(name)) continue
  const sql = fs.readFileSync(path.join(migrationsDir, name, "migration.sql"), "utf8")
  const checksum = crypto.createHash("sha256").update(sql).digest("hex")
  try {
    db.exec(sql)
    db.prepare(
      "INSERT INTO _prisma_migrations (id, checksum, finished_at, migration_name, applied_steps_count) VALUES (?, ?, datetime('now'), ?, 1)"
    ).run(crypto.randomUUID(), checksum, name)
    console.log(`Applied: ${name}`)
    count++
  } catch (err) {
    // Some older databases already have the column, index or table that a
    // gap-fix migration adds (an early table rebuild dropped columns only on
    // fresh installs). Treat that as applied; any other failure still aborts.
    const alreadySatisfied = /duplicate column name|already exists/i.test(err.message)
    if (alreadySatisfied) {
      db.prepare(
        "INSERT INTO _prisma_migrations (id, checksum, finished_at, migration_name, applied_steps_count) VALUES (?, ?, datetime('now'), ?, 1)"
      ).run(crypto.randomUUID(), checksum, name)
      console.log(`Applied: ${name} (already satisfied: ${err.message})`)
      count++
      continue
    }
    console.error(`Failed to apply migration ${name}:`, err.message)
    db.close()
    process.exit(1)
  }
}

if (count === 0) console.log("Database up to date.")
db.close()
