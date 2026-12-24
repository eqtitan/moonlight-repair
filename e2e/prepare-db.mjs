// Builds a fresh e2e database before the app starts: the real migration chain
// (same runner the container uses), then a small seed. Run by the Playwright
// webServer command, so every run starts from the same state.
import fs from "node:fs"
import path from "node:path"
import { execFileSync } from "node:child_process"
import Database from "better-sqlite3"
import bcrypt from "bcryptjs"
import { DB_PATH, OWNER_PASSWORD, SHOP, PARTS } from "./fixtures.mjs"

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true })
for (const f of [DB_PATH, `${DB_PATH}-wal`, `${DB_PATH}-shm`]) fs.rmSync(f, { force: true })
execFileSync(process.execPath, ["migrate.js"], { env: { ...process.env, DATABASE_URL: `file:${DB_PATH}` }, stdio: "inherit" })

const db = new Database(DB_PATH)
const setting = db.prepare(`INSERT INTO "Setting"("key","value") VALUES(?,?) ON CONFLICT("key") DO UPDATE SET "value"=excluded."value"`)
setting.run("admin_password_hash", bcrypt.hashSync(OWNER_PASSWORD, 10))
setting.run("business_name", SHOP.name)
setting.run("business_phone", SHOP.phone)
setting.run("tax_rate_default", SHOP.taxRate)
setting.run("warranty_days_default", SHOP.warrantyDays)
setting.run("device_types", "Laptop\nDesktop\nPhone\nTablet\nOther")
const now = new Date().toISOString()
db.prepare(`INSERT INTO "Part"("id","kind","name","sellPrice","taxable","active","quantityOnHand","lowStockThreshold","createdAt") VALUES(?,?,?,?,?,?,?,?,?)`)
  .run(PARTS.battery.id, "PART", PARTS.battery.name, PARTS.battery.price, 1, 1, PARTS.battery.stock, 1, now)
db.prepare(`INSERT INTO "Part"("id","kind","name","sellPrice","taxable","active","rateType","createdAt") VALUES(?,?,?,?,?,?,?,?)`)
  .run(PARTS.labor.id, "SERVICE", PARTS.labor.name, PARTS.labor.price, 1, 1, "FLAT", now)
db.prepare(`INSERT INTO "Part"("id","kind","name","sellPrice","taxable","active","rateType","createdAt") VALUES(?,?,?,?,?,?,?,?)`)
  .run(PARTS.hourly.id, "SERVICE", PARTS.hourly.name, PARTS.hourly.price, 1, 1, "HOURLY", now)
db.close()
console.log(`e2e database ready: ${DB_PATH}`)
