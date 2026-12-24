// Pure rules for benches / work areas ("Bench 1", "Shelf A", "Waiting for
// parts"). Settings edits the list as name + colour; saving turns it into
// creates/updates on Bench rows. A removed bench is only retired, so tickets
// on it still show where they are.

export const BENCH_COLORS = ["violet", "blue", "emerald", "amber", "red", "zinc"] as const
export type BenchColor = (typeof BENCH_COLORS)[number]

/** Tailwind classes per colour, spelled out so the build keeps them. */
export const BENCH_STYLES: Record<BenchColor, { chip: string; dot: string }> = {
  violet: { chip: "bg-violet-900/50 text-violet-200 border-violet-700", dot: "bg-violet-400" },
  blue: { chip: "bg-blue-900/50 text-blue-200 border-blue-700", dot: "bg-blue-400" },
  emerald: { chip: "bg-emerald-900/50 text-emerald-200 border-emerald-700", dot: "bg-emerald-400" },
  amber: { chip: "bg-amber-900/50 text-amber-200 border-amber-700", dot: "bg-amber-400" },
  red: { chip: "bg-red-900/50 text-red-200 border-red-700", dot: "bg-red-400" },
  zinc: { chip: "bg-zinc-800 text-zinc-200 border-zinc-600", dot: "bg-zinc-400" },
}

export function benchStyle(color: string) {
  return BENCH_STYLES[(BENCH_COLORS as readonly string[]).includes(color) ? (color as BenchColor) : "zinc"]
}

export function nextColor(color: string): BenchColor {
  const i = (BENCH_COLORS as readonly string[]).indexOf(color)
  return BENCH_COLORS[(i + 1) % BENCH_COLORS.length]
}

export type BenchInput = { name: string; color: string }

/** Read the editor's JSON: trim names, drop blanks and case-insensitive duplicates, fix unknown colours. */
export function parseBenchList(raw: string): BenchInput[] {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(data)) return []
  const seen = new Set<string>()
  const out: BenchInput[] = []
  for (const d of data) {
    if (!d || typeof d !== "object") continue
    const name = String((d as { name?: unknown }).name ?? "").trim().replace(/\s+/g, " ").slice(0, 40)
    const color = String((d as { color?: unknown }).color ?? "")
    const key = name.toLowerCase()
    if (!name || seen.has(key)) continue
    seen.add(key)
    out.push({ name, color: (BENCH_COLORS as readonly string[]).includes(color) ? color : "zinc" })
  }
  return out.slice(0, 40)
}

export type ExistingBench = { id: string; name: string; color: string; active: boolean; sortOrder: number }
export type BenchSyncPlan = {
  create: { name: string; color: string; sortOrder: number }[]
  update: { id: string; color: string; active: boolean; sortOrder: number }[]
}

export function planBenchSync(existing: ExistingBench[], desired: BenchInput[]): BenchSyncPlan {
  const byName = new Map(existing.map((e) => [e.name.toLowerCase(), e]))
  const plan: BenchSyncPlan = { create: [], update: [] }
  const kept = new Set<string>()
  desired.forEach((b, i) => {
    const sortOrder = (i + 1) * 10
    const match = byName.get(b.name.toLowerCase())
    if (!match) { plan.create.push({ name: b.name, color: b.color, sortOrder }); return }
    kept.add(match.id)
    if (!match.active || match.sortOrder !== sortOrder || match.color !== b.color) {
      plan.update.push({ id: match.id, color: b.color, active: true, sortOrder })
    }
  })
  for (const e of existing) {
    if (!kept.has(e.id) && e.active) plan.update.push({ id: e.id, color: e.color, active: false, sortOrder: e.sortOrder })
  }
  return plan
}
