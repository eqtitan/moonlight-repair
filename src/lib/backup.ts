import fs from "fs"
import path from "path"
import { execFileSync } from "child_process"
import Database from "better-sqlite3"
import { filesToPrune } from "@/lib/backup-retention"
import { localToday } from "@/lib/service-reminders"

export async function runBackup() {
  const dbUrl = process.env.DATABASE_URL ?? ""
  const dbPath = dbUrl.replace("file:", "").replace(/^\.\//, "")
  // turbopackIgnore: this runtime path isn't a build input; without the hint
  // the build traces (and ships) the entire project into the server bundle.
  const absDbPath = path.isAbsolute(dbPath) ? dbPath : path.join(/* turbopackIgnore: true */ process.cwd(), dbPath)

  if (!fs.existsSync(absDbPath)) {
    return { success: false, error: `DB not found at ${absDbPath}` }
  }

  const dataDir = path.dirname(absDbPath)
  const backupDir = path.join(dataDir, "backups")
  fs.mkdirSync(backupDir, { recursive: true })

  const stamp = localToday()
  const dest = path.join(backupDir, `bench-${stamp}.db`)

  // VACUUM INTO refuses to write to an existing file, so clear any prior
  // snapshot for today (e.g. a manual re-run) before taking a fresh one.
  if (fs.existsSync(dest)) fs.unlinkSync(dest)

  // VACUUM INTO is atomic and WAL-safe — captures a consistent snapshot
  // even when writes are in flight, and produces a single clean .db file.
  const db = new Database(absDbPath, { readonly: true })
  try {
    db.exec(`VACUUM INTO '${dest}'`)
  } finally {
    db.close()
  }

  // Back up uploaded photos too — they live outside the DB and would
  // otherwise be lost on appdata loss while the DB still references them.
  let uploadsBackup: string | null = null
  const uploadsDir = path.join(dataDir, "uploads")
  if (fs.existsSync(uploadsDir) && fs.readdirSync(uploadsDir).length > 0) {
    uploadsBackup = path.join(backupDir, `uploads-${stamp}.tar.gz`)
    try {
      execFileSync("tar", ["-czf", uploadsBackup, "-C", dataDir, "uploads"])
    } catch (err) {
      console.error("Uploads backup failed:", err)
      uploadsBackup = null
    }
  }

  // Prune only this job's own snapshots, keeping a floor (see backup-retention)
  const existing = fs.readdirSync(backupDir).map((name) => ({
    name,
    mtimeMs: fs.statSync(path.join(backupDir, name)).mtimeMs,
  }))
  for (const name of filesToPrune(existing, Date.now())) fs.unlinkSync(path.join(backupDir, name))

  return { success: true, path: dest, uploads: uploadsBackup }
}
