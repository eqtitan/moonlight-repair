// "Common problems": a pick-list of standard issues ("No power", "Cracked
// screen") that fills in the reported issue at intake. Each one can also be
// shown on the public booking form. Stored in the `common_problems` setting
// as JSON; nothing references a problem by id, so a plain list is enough.

export type CommonProblem = { name: string; public: boolean }

export const COMMON_PROBLEMS_KEY = "common_problems"
const MAX_NAME = 80
const MAX_ITEMS = 60

/** Read the setting. Anything malformed is dropped rather than throwing. */
export function parseCommonProblems(raw: string | null | undefined): CommonProblem[] {
  if (!raw) return []
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(data)) return []
  return cleanCommonProblems(
    data
      .filter((d): d is { name: unknown; public?: unknown } => !!d && typeof d === "object" && "name" in d)
      .map((d) => ({ name: String(d.name ?? ""), public: d.public === true })),
  )
}

/** Trim names, drop blanks and case-insensitive duplicates, keep order. */
export function cleanCommonProblems(items: CommonProblem[]): CommonProblem[] {
  const seen = new Set<string>()
  const out: CommonProblem[] = []
  for (const it of items) {
    const name = it.name.trim().replace(/\s+/g, " ").slice(0, MAX_NAME)
    const key = name.toLowerCase()
    if (!name || seen.has(key)) continue
    seen.add(key)
    out.push({ name, public: !!it.public })
    if (out.length >= MAX_ITEMS) break
  }
  return out
}

export function serializeCommonProblems(items: CommonProblem[]): string {
  return JSON.stringify(cleanCommonProblems(items))
}

/** Add a picked problem to the issue text, one per line, without repeating it. */
export function appendProblem(current: string, problem: string): string {
  const lines = current.split("\n").map((l) => l.trim()).filter(Boolean)
  if (lines.some((l) => l.toLowerCase() === problem.toLowerCase())) return current
  return [...lines, problem].join("\n")
}
