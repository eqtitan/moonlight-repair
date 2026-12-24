// Pure rules for the "How did you hear about us?" list, kept free of Prisma
// so they can be unit-tested. Settings edits the list as plain names; saving
// turns that into creates/updates on ReferralSource rows. A removed name is
// only deactivated, so customers who picked it keep their answer for reports.

export type ExistingSource = { id: string; name: string; active: boolean; sortOrder: number }

export type SourceSyncPlan = {
  create: { name: string; sortOrder: number }[]
  update: { id: string; active: boolean; sortOrder: number }[]
}

export function cleanSourceNames(raw: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const line of raw.split("\n")) {
    const name = line.trim().slice(0, 60)
    const key = name.toLowerCase()
    if (!name || seen.has(key)) continue
    seen.add(key)
    out.push(name)
  }
  return out
}

export function planReferralSourceSync(existing: ExistingSource[], desired: string[]): SourceSyncPlan {
  const byName = new Map(existing.map((e) => [e.name.toLowerCase(), e]))
  const plan: SourceSyncPlan = { create: [], update: [] }
  const kept = new Set<string>()
  desired.forEach((name, i) => {
    const sortOrder = (i + 1) * 10
    const match = byName.get(name.toLowerCase())
    if (!match) { plan.create.push({ name, sortOrder }); return }
    kept.add(match.id)
    if (!match.active || match.sortOrder !== sortOrder) plan.update.push({ id: match.id, active: true, sortOrder })
  })
  for (const e of existing) {
    if (!kept.has(e.id) && e.active) plan.update.push({ id: e.id, active: false, sortOrder: e.sortOrder })
  }
  return plan
}

export type SourceReportRow = { name: string; customers: number; revenue: number }

/**
 * Customers and paid revenue per source, biggest first. Customers with no
 * answer are grouped as "Not asked" so the totals still add up.
 */
export function summarizeBySource(
  customers: { sourceName: string | null; paid: number }[],
): SourceReportRow[] {
  const rows = new Map<string, SourceReportRow>()
  for (const c of customers) {
    const name = c.sourceName ?? "Not asked"
    const row = rows.get(name) ?? { name, customers: 0, revenue: 0 }
    row.customers++
    row.revenue = Math.round((row.revenue + c.paid) * 100) / 100
    rows.set(name, row)
  }
  return [...rows.values()].sort((a, b) => b.customers - a.customers || b.revenue - a.revenue || a.name.localeCompare(b.name))
}
