"use client"

import { useState, useRef, useEffect, useMemo } from "react"

/**
 * Free-text input with a filtered suggestion dropdown. Unlike CatalogCombobox,
 * the value is an arbitrary string — suggestions are a convenience, not a
 * constraint. Use for brand/model where techs must be able to type anything.
 */
export function TextCombobox({
  value,
  onChange,
  suggestions,
  placeholder,
  name,
  disabled,
}: {
  value: string
  onChange: (v: string) => void
  suggestions: string[]
  placeholder?: string
  name?: string
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(-1)
  const ref = useRef<HTMLDivElement>(null)

  const filtered = useMemo(() => {
    const q = value.trim().toLowerCase()
    const list = q ? suggestions.filter((s) => s.toLowerCase().includes(q) && s.toLowerCase() !== q) : suggestions
    return list.slice(0, 50)
  }, [suggestions, value])

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", onDoc)
    return () => document.removeEventListener("mousedown", onDoc)
  }, [])

  function choose(s: string) {
    onChange(s)
    setOpen(false)
    setHighlight(-1)
  }

  return (
    <div ref={ref} className="relative">
      {name && <input type="hidden" name={name} value={value} />}
      <input
        type="text"
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setHighlight(-1) }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHighlight((h) => Math.min(h + 1, filtered.length - 1)) }
          else if (e.key === "ArrowUp") { e.preventDefault(); setHighlight((h) => Math.max(h - 1, 0)) }
          else if (e.key === "Enter") { if (open && highlight >= 0 && filtered[highlight]) { e.preventDefault(); choose(filtered[highlight]) } }
          else if (e.key === "Escape") { setOpen(false) }
        }}
        className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 disabled:opacity-50"
      />
      {open && filtered.length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-1 z-50 max-h-52 overflow-y-auto bg-zinc-900 border border-zinc-700 rounded-lg shadow-xl">
          {filtered.map((s, idx) => (
            <button
              key={s}
              type="button"
              onMouseEnter={() => setHighlight(idx)}
              onClick={() => choose(s)}
              className={`w-full text-left px-3 py-2 text-sm transition-colors ${
                idx === highlight ? "bg-violet-600/30 text-white" : "text-zinc-300 hover:bg-zinc-800"
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
