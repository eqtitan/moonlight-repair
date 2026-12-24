"use client"

import { useState } from "react"

/**
 * Editable list of short strings shown as removable chips with an add box.
 * Serializes to a newline-delimited hidden input for form submission.
 */
export function ListEditor({
  name,
  defaultValue,
  placeholder = "Add an item…",
}: {
  name: string
  defaultValue: string[]
  placeholder?: string
}) {
  const [items, setItems] = useState<string[]>(defaultValue)
  const [draft, setDraft] = useState("")

  function add() {
    const v = draft.trim()
    if (!v || items.includes(v)) { setDraft(""); return }
    setItems((prev) => [...prev, v])
    setDraft("")
  }

  function remove(i: number) {
    setItems((prev) => prev.filter((_, j) => j !== i))
  }

  return (
    <div className="space-y-2">
      <input type="hidden" name={name} value={items.join("\n")} />
      <div className="flex flex-wrap gap-2">
        {items.length === 0 && <span className="text-xs text-zinc-600">None yet</span>}
        {items.map((it, i) => (
          <span key={`${it}-${i}`} className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-zinc-800 border border-zinc-700 rounded-full text-xs text-zinc-300">
            {it}
            <button type="button" onClick={() => remove(i)} className="text-zinc-500 hover:text-red-400">✕</button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add() } }}
          placeholder={placeholder}
          className="flex-1 px-3 py-1.5 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
        />
        <button type="button" onClick={add} className="px-3 py-1.5 bg-zinc-700 hover:bg-zinc-600 text-zinc-200 text-sm rounded-lg">Add</button>
      </div>
    </div>
  )
}
