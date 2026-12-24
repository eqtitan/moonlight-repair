"use client"

import { useState } from "react"
import { cleanCommonProblems, type CommonProblem } from "@/lib/common-problems"

/**
 * Chips for the common-problems list. Each chip has a globe toggle for
 * "also show on the public booking form". Serializes to JSON in a hidden input.
 */
export function CommonProblemsEditor({ name, defaultValue }: { name: string; defaultValue: CommonProblem[] }) {
  const [items, setItems] = useState<CommonProblem[]>(defaultValue)
  const [draft, setDraft] = useState("")

  function add() {
    setItems((prev) => cleanCommonProblems([...prev, { name: draft, public: false }]))
    setDraft("")
  }

  return (
    <div className="space-y-2">
      <input type="hidden" name={name} value={JSON.stringify(items)} />
      <div className="flex flex-wrap gap-2">
        {items.length === 0 && <span className="text-xs text-zinc-600">None yet</span>}
        {items.map((it, i) => (
          <span key={it.name} className={`inline-flex items-center gap-1.5 px-2.5 py-1 border rounded-full text-xs ${it.public ? "bg-violet-950/50 border-violet-800 text-violet-200" : "bg-zinc-800 border-zinc-700 text-zinc-300"}`}>
            <button type="button" title={it.public ? "Shown on the booking form (click to hide)" : "Staff only (click to show on the booking form)"}
              aria-label={`${it.name}: ${it.public ? "on booking form" : "staff only"}`} aria-pressed={it.public}
              onClick={() => setItems((prev) => prev.map((p, j) => (j === i ? { ...p, public: !p.public } : p)))}
              className={it.public ? "" : "opacity-25 grayscale hover:opacity-70"}>🌐</button>
            {it.name}
            <button type="button" aria-label={`Remove ${it.name}`} onClick={() => setItems((prev) => prev.filter((_, j) => j !== i))} className="text-zinc-500 hover:text-red-400">✕</button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <input value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="New common problem"
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add() } }}
          placeholder="Add a problem…"
          className="flex-1 px-3 py-1.5 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500" />
        <button type="button" onClick={add} className="px-3 py-1.5 bg-zinc-700 hover:bg-zinc-600 text-zinc-200 text-sm rounded-lg">Add</button>
      </div>
    </div>
  )
}
