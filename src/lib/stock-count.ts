// Stock counts: what finishing a count does to stock. Pure so it can be
// unit-tested; used by inventory/count actions and pages.
import { roundCents } from "@/lib/money"

export type CountLine = { partId: string; expectedQty: number; countedQty: number }

/** Parse what someone typed in a count box: a whole number ≥ 0, or blank (not counted). */
export function parseCountInput(raw: string): { ok: true; value: number | null } | { ok: false; error: string } {
  const t = raw.trim()
  if (t === "") return { ok: true, value: null }
  if (!/^\d+$/.test(t)) return { ok: false, error: "Enter a whole number, 0 or more" }
  const n = parseInt(t, 10)
  if (n > 100000) return { ok: false, error: "That's more than 100,000; check the number" }
  return { ok: true, value: n }
}

export type PlannedChange = { partId: string; delta: number; before: number; after: number; floored: boolean }

/**
 * Finishing applies each counted line's difference (counted − what was
 * expected when it was counted) to the part's stock as it is now, so a sale
 * or repair that used the part after it was counted isn't undone. Stock never
 * goes below 0 (`floored` marks where that kicked in). Uncounted parts and
 * lines with no difference change nothing.
 */
export function planCountFinish(lines: CountLine[], currentQty: Map<string, number>): PlannedChange[] {
  const out: PlannedChange[] = []
  for (const l of lines) {
    const delta = l.countedQty - l.expectedQty
    if (delta === 0) continue
    const before = currentQty.get(l.partId)
    if (before === undefined) continue // part deleted since
    const raw = before + delta
    const after = Math.max(0, raw)
    out.push({ partId: l.partId, delta: after - before, before, after, floored: raw < 0 })
  }
  return out
}

/** Differences with their cost value, for the review screen and past counts. */
export function summarizeCount(
  lines: CountLine[],
  parts: { id: string; costPrice: number }[],
  totalParts: number,
) {
  const cost = new Map(parts.map((p) => [p.id, p.costPrice]))
  const diffs = lines
    .map((l) => ({ ...l, diff: l.countedQty - l.expectedQty, value: roundCents((l.countedQty - l.expectedQty) * (cost.get(l.partId) ?? 0)) }))
    .filter((d) => d.diff !== 0)
  return {
    counted: lines.length,
    uncounted: Math.max(0, totalParts - lines.length),
    diffs,
    unitsOver: diffs.filter((d) => d.diff > 0).reduce((s, d) => s + d.diff, 0),
    unitsShort: diffs.filter((d) => d.diff < 0).reduce((s, d) => s - d.diff, 0),
    netValue: roundCents(diffs.reduce((s, d) => s + d.value, 0)),
  }
}

/** A scanned or typed code: exact SKU first (ignoring case and spaces at the ends), then exact name. */
export function findPartByCode<T extends { id: string; sku: string | null; name: string }>(parts: T[], code: string): T | null {
  const c = code.trim().toLowerCase()
  if (!c) return null
  return parts.find((p) => p.sku?.trim().toLowerCase() === c) ?? parts.find((p) => p.name.trim().toLowerCase() === c) ?? null
}
