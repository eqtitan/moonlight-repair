import { describe, it, expect } from "vitest"
import { filesToPrune } from "./backup-retention"

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2026, 10, 1)
const ago = (days: number) => NOW - days * DAY

describe("filesToPrune", () => {
  it("never touches files other tools own", () => {
    const files = [
      { name: "bench-nightly-20260701-034501.db", mtimeMs: ago(120) },
      { name: "bench-nightly-20260701-034501.env", mtimeMs: ago(120) },
      { name: "bench-pre-0.4.0-deploy-20260711012208.db", mtimeMs: ago(110) },
      { name: "bench-pre-deploy-20260706213429.db", mtimeMs: ago(115) },
      { name: "logs", mtimeMs: ago(200) },
    ]
    expect(filesToPrune(files, NOW)).toEqual([])
  })

  it("deletes its own snapshots older than 30 days beyond the newest 7", () => {
    const files = Array.from({ length: 40 }, (_, i) => ({ name: `bench-2026-09-${String(i).padStart(2, "0")}.db`, mtimeMs: ago(i) }))
    const doomed = filesToPrune(files, NOW)
    expect(doomed).toHaveLength(9) // ages 31..39
    expect(doomed.every((n) => files.find((f) => f.name === n)!.mtimeMs < ago(30))).toBe(true)
  })

  it("keeps the newest 7 even when everything is old (job stopped for months)", () => {
    const files = Array.from({ length: 20 }, (_, i) => ({ name: `bench-2026-06-${String(i + 1).padStart(2, "0")}.db`, mtimeMs: ago(100 + i) }))
    const doomed = filesToPrune(files, NOW)
    expect(doomed).toHaveLength(13)
    const kept = files.filter((f) => !doomed.includes(f.name)).map((f) => f.mtimeMs)
    expect(Math.min(...kept)).toBe(ago(106)) // the 7 newest survive
  })

  it("applies the floor separately to upload archives", () => {
    const files = [
      ...Array.from({ length: 10 }, (_, i) => ({ name: `bench-2026-01-${String(i + 1).padStart(2, "0")}.db`, mtimeMs: ago(200 + i) })),
      ...Array.from({ length: 3 }, (_, i) => ({ name: `uploads-2026-01-0${i + 1}.tar.gz`, mtimeMs: ago(200 + i) })),
    ]
    const doomed = filesToPrune(files, NOW)
    expect(doomed.filter((n) => n.startsWith("bench-"))).toHaveLength(3)
    expect(doomed.filter((n) => n.startsWith("uploads-"))).toHaveLength(0)
  })
})
