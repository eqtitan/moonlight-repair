"use client"

import { useState } from "react"
import { benchStyle, nextColor, parseBenchList, type BenchInput } from "@/lib/benches"

/** Chips for benches / shelves. Click the dot to change colour. Serializes to JSON in a hidden input. */
export function BenchesEditor({ name, defaultValue }: { name: string; defaultValue: BenchInput[] }) {
  const [items, setItems] = useState<BenchInput[]>(defaultValue)
  const [draft, setDraft] = useState("")

  function add() {
    setItems((prev) => parseBenchList(JSON.stringify([...prev, { name: draft, color: "zinc" }])))
    setDraft("")
  }

  return (
    <div className="space-y-2">
      <input type="hidden" name={name} value={JSON.stringify(items)} />
      <div className="flex flex-wrap gap-2">
        {items.length === 0 && <span className="text-xs text-zinc-600">None yet</span>}
        {items.map((it, i) => (
          <span key={it.name} className={`inline-flex items-center gap-1.5 px-2.5 py-1 border rounded-full text-xs ${benchStyle(it.color).chip}`}>
            <button type="button" aria-label={`Change colour of ${it.name}`} title="Change colour"
              onClick={() => setItems((prev) => prev.map((p, j) => (j === i ? { ...p, color: nextColor(p.color) } : p)))}
              className={`w-3 h-3 rounded-full ${benchStyle(it.color).dot}`} />
            {it.name}
            <button type="button" aria-label={`Remove ${it.name}`} onClick={() => setItems((prev) => prev.filter((_, j) => j !== i))}
              className="opacity-60 hover:opacity-100 hover:text-red-400">✕</button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <input value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="New bench or shelf"
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add() } }}
          placeholder="Add a bench or shelf…"
          className="flex-1 px-3 py-1.5 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500" />
        <button type="button" onClick={add} className="px-3 py-1.5 bg-zinc-700 hover:bg-zinc-600 text-zinc-200 text-sm rounded-lg">Add</button>
      </div>
    </div>
  )
}
