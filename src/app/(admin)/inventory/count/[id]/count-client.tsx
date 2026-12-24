"use client"

import { useMemo, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { formatCurrency } from "@/lib/utils"
import { findPartByCode, parseCountInput, summarizeCount, type CountLine } from "@/lib/stock-count"

type Part = { id: string; name: string; sku: string | null; quantityOnHand: number; costPrice: number }
type SaveResult = { success?: boolean; error?: string; expected?: number; counted?: number | null }

export function CountClient({
  countId,
  parts,
  lines: initialLines,
  canFinish,
  saveLine,
  finish,
  cancel,
}: {
  countId: string
  parts: Part[]
  lines: CountLine[]
  canFinish: boolean
  saveLine: (countId: string, partId: string, counted: number | null) => Promise<SaveResult>
  finish: (countId: string) => Promise<{ success?: boolean; error?: string }>
  cancel: (countId: string) => Promise<{ success?: boolean; error?: string }>
}) {
  const router = useRouter()
  const [lines, setLines] = useState<Map<string, CountLine>>(() => new Map(initialLines.map((l) => [l.partId, l])))
  const [drafts, setDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(initialLines.map((l) => [l.partId, String(l.countedQty)])),
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState<Record<string, boolean>>({})
  const [search, setSearch] = useState("")
  const [scan, setScan] = useState("")
  const [scanMsg, setScanMsg] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const inputs = useRef<Record<string, HTMLInputElement | null>>({})

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    return q ? parts.filter((p) => p.name.toLowerCase().includes(q) || (p.sku ?? "").toLowerCase().includes(q)) : parts
  }, [parts, search])

  const summary = summarizeCount([...lines.values()], parts, parts.length)
  const byId = new Map(parts.map((p) => [p.id, p]))

  async function commit(partId: string) {
    const raw = drafts[partId] ?? ""
    const parsed = parseCountInput(raw)
    if (!parsed.ok) { setErrors((e) => ({ ...e, [partId]: parsed.error })); return }
    setErrors((e) => { const n = { ...e }; delete n[partId]; return n })
    const saved = lines.get(partId)
    if ((saved ? saved.countedQty : null) === parsed.value) return
    setSaving((s) => ({ ...s, [partId]: true }))
    try {
      const r = await saveLine(countId, partId, parsed.value)
      if (r.error) { setErrors((e) => ({ ...e, [partId]: r.error! })); return }
      setLines((prev) => {
        const next = new Map(prev)
        if (parsed.value === null) next.delete(partId)
        else next.set(partId, { partId, expectedQty: r.expected ?? 0, countedQty: parsed.value })
        return next
      })
    } catch {
      setErrors((e) => ({ ...e, [partId]: "Not saved; check the connection and try again" }))
    } finally {
      setSaving((s) => ({ ...s, [partId]: false }))
    }
  }

  function focusPart(partId: string) {
    setSearch("")
    // After the list re-renders unfiltered.
    setTimeout(() => { const el = inputs.current[partId]; el?.focus(); el?.select(); el?.scrollIntoView({ block: "center" }) }, 0)
  }

  function onScan(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return
    e.preventDefault()
    const p = findPartByCode(parts, scan)
    if (p) { setScanMsg(null); setScan(""); focusPart(p.id) }
    else setScanMsg(scan.trim() ? `No part with SKU or name "${scan.trim()}"` : null)
  }

  function nextAfter(partId: string) {
    const i = shown.findIndex((p) => p.id === partId)
    const next = shown[i + 1]
    if (!next) return false
    const el = inputs.current[next.id]
    el?.focus()
    el?.select()
    return true
  }

  function doFinish() {
    if (!confirm(`Apply ${summary.diffs.length} change${summary.diffs.length === 1 ? "" : "s"} to stock? Parts not counted stay as they are.`)) return
    setActionError(null)
    startTransition(async () => {
      const r = await finish(countId)
      if (r.error) setActionError(r.error)
      else router.refresh()
    })
  }

  function doCancel() {
    if (!confirm("Throw this count away? No stock will change.")) return
    setActionError(null)
    startTransition(async () => {
      const r = await cancel(countId)
      if (r.error) setActionError(r.error)
      else router.push("/inventory/count")
    })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <input
          aria-label="Scan or type a SKU"
          value={scan}
          onChange={(e) => setScan(e.target.value)}
          onKeyDown={onScan}
          placeholder="Scan or type a SKU, then Enter"
          className="flex-1 min-w-48 px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
        />
        <input
          aria-label="Search parts"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name"
          className="flex-1 min-w-48 px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
        />
      </div>
      {scanMsg && <p className="text-sm text-amber-400">{scanMsg}</p>}

      <p className="text-sm text-zinc-400" data-testid="count-progress">
        {summary.counted} of {parts.length} counted
        {summary.diffs.length > 0 && <span className="text-amber-300"> · {summary.diffs.length} differ{summary.diffs.length === 1 ? "s" : ""}</span>}
      </p>

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl divide-y divide-zinc-800/70">
        {shown.length === 0 && <p className="px-4 py-3 text-sm text-zinc-500">No parts match.</p>}
        {shown.map((p) => {
          const line = lines.get(p.id)
          const expected = line ? line.expectedQty : p.quantityOnHand
          const diff = line ? line.countedQty - line.expectedQty : 0
          return (
            <div key={p.id} className={`flex flex-wrap items-center gap-3 px-4 py-2.5 ${diff !== 0 ? "bg-amber-950/20" : ""}`} data-testid={`count-row-${p.id}`}>
              <div className="flex-1 min-w-40">
                <p className="text-sm text-zinc-200">{p.name}</p>
                <p className="text-xs text-zinc-500">{p.sku ? `SKU ${p.sku} · ` : ""}Moonlight has {expected}</p>
              </div>
              <div className="flex items-center gap-2">
                {line && diff !== 0 && (
                  <span className={`text-xs font-mono ${diff > 0 ? "text-emerald-400" : "text-red-400"}`}>{diff > 0 ? `+${diff}` : diff}</span>
                )}
                {line && diff === 0 && <span className="text-xs text-zinc-500">✓</span>}
                <input
                  ref={(el) => { inputs.current[p.id] = el }}
                  aria-label={`Count for ${p.name}`}
                  inputMode="numeric"
                  value={drafts[p.id] ?? ""}
                  onChange={(e) => setDrafts((d) => ({ ...d, [p.id]: e.target.value }))}
                  onBlur={() => commit(p.id)}
                  // Enter moves on; leaving the box (blur) is what saves.
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (!nextAfter(p.id)) e.currentTarget.blur() } }}
                  placeholder="–"
                  className={`w-20 px-2 py-1.5 bg-zinc-800 border rounded-lg text-white text-sm text-center focus:outline-none focus:ring-2 focus:ring-violet-500 ${errors[p.id] ? "border-red-600" : "border-zinc-700"}`}
                />
                <span className="w-10 text-xs text-zinc-500">{saving[p.id] ? "saving" : line ? "saved" : ""}</span>
              </div>
              {errors[p.id] && <p className="basis-full text-xs text-red-400">{errors[p.id]}</p>}
            </div>
          )
        })}
      </div>

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3" data-testid="count-review">
        <h2 className="text-sm font-semibold text-zinc-200">Review</h2>
        {summary.diffs.length === 0 ? (
          <p className="text-sm text-zinc-400">{summary.counted === 0 ? "Nothing counted yet." : "Everything counted so far matches."}</p>
        ) : (
          <div className="space-y-1 text-sm">
            {summary.diffs.map((d) => (
              <div key={d.partId} className="flex justify-between gap-2">
                <span className="text-zinc-300">{byId.get(d.partId)?.name}</span>
                <span className="text-zinc-400">
                  {d.expectedQty} → {d.countedQty}{" "}
                  <span className={`font-mono ${d.diff > 0 ? "text-emerald-400" : "text-red-400"}`}>{d.diff > 0 ? `+${d.diff}` : d.diff}</span>
                  {" "}· {formatCurrency(d.value)}
                </span>
              </div>
            ))}
            <div className="flex justify-between gap-2 border-t border-zinc-800 pt-1 font-medium">
              <span className="text-zinc-300">{summary.unitsOver} over, {summary.unitsShort} short</span>
              <span className="text-white">Net {formatCurrency(summary.netValue)}</span>
            </div>
          </div>
        )}
        {summary.uncounted > 0 && (
          <p className="text-xs text-zinc-500">{summary.uncounted} part{summary.uncounted === 1 ? "" : "s"} not counted; {summary.uncounted === 1 ? "it stays" : "they stay"} as {summary.uncounted === 1 ? "it is" : "they are"}.</p>
        )}
        {actionError && <p className="text-sm text-red-400">{actionError}</p>}
        {canFinish ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={doFinish}
              disabled={pending || summary.counted === 0 || Object.values(saving).some(Boolean)}
              className="px-4 py-2 bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"
            >
              {pending ? "Working…" : "Finish count"}
            </button>
            <button
              type="button"
              onClick={doCancel}
              disabled={pending}
              className="px-4 py-2 bg-zinc-800 hover:bg-red-900/40 hover:text-red-300 text-zinc-400 text-sm rounded-lg transition-colors"
            >
              Cancel count
            </button>
          </div>
        ) : (
          <p className="text-xs text-zinc-500">A manager or the owner finishes the count.</p>
        )}
      </div>
    </div>
  )
}
