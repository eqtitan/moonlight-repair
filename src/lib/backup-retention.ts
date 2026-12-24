// Which in-app backup files to delete. Pure so it can be unit-tested.
//
// Only files this app writes are ever candidates: `bench-YYYY-MM-DD.db` and
// `uploads-YYYY-MM-DD.tar.gz`. The same folder also holds host-side nightly
// snapshots (`bench-nightly-*`) and pre-deploy snapshots (`bench-pre-*`) that
// other tools own; the old rule ("starts with bench-, ends with .db, older
// than 30 days") would have deleted all of those too. Each kind also keeps
// its newest KEEP_MIN files regardless of age, so a backup job that silently
// stopped for a month can't come back and wipe everything older.

export const MAX_AGE_DAYS = 30
export const KEEP_MIN = 7

const KINDS = [/^bench-\d{4}-\d{2}-\d{2}\.db$/, /^uploads-\d{4}-\d{2}-\d{2}\.tar\.gz$/]

export type BackupFile = { name: string; mtimeMs: number }

export function filesToPrune(files: BackupFile[], now: number, maxAgeDays = MAX_AGE_DAYS, keepMin = KEEP_MIN): string[] {
  const cutoff = now - maxAgeDays * 24 * 60 * 60 * 1000
  const doomed: string[] = []
  for (const kind of KINDS) {
    const mine = files.filter((f) => kind.test(f.name)).sort((a, b) => b.mtimeMs - a.mtimeMs)
    for (const f of mine.slice(keepMin)) if (f.mtimeMs < cutoff) doomed.push(f.name)
  }
  return doomed
}
