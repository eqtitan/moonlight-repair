"use client"

import { useState, useRef, useEffect, useMemo } from "react"
import { formatCurrency } from "@/lib/utils"

export type CatalogOption = {
  id: string
  name: string
  sellPrice: number
  quantityOnHand: number
  kind: string
  rateType: string | null
}

/**
 * Searchable, type-to-filter picker for catalog items (parts + services).
 * Keyboard: ↑/↓ to move, Enter to select, Esc to close. Out-of-stock parts
 * are shown but not selectable.
 */
export function CatalogCombobox({
  items,
  value,
  onChange,
  placeholder = "Search parts & services…",
  allowOutOfStock = false,
}: {
  items: CatalogOption[]
  value: string
  onChange: (id: string) => void
  placeholder?: string
  /** Let out-of-stock parts be picked (a repair quote can include a part still to be ordered). */
  allowOutOfStock?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [highlight, setHighlight] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const selected = items.find((i) => i.id === value) ?? null

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const matches = q ? items.filter((i) => i.name.toLowerCase().includes(q)) : items
    // Parts first, then services; stable by name within each.
    return [...matches].sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "PART" ? -1 : 1
      return a.name.localeCompare(b.name)
    })
  }, [items, query])

  const isSelectable = (i: CatalogOption) => allowOutOfStock || !(i.kind === "PART" && i.quantityOnHand <= 0)
  const selectableIdxs = filtered.map((i, idx) => (isSelectable(i) ? idx : -1)).filter((x) => x >= 0)

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", onDoc)
    return () => document.removeEventListener("mousedown", onDoc)
  }, [])

  // Keep the highlighted row on a selectable item when the list changes.
  useEffect(() => {
    if (!open) return
    if (!selectableIdxs.includes(highlight)) setHighlight(selectableIdxs[0] ?? -1)
  }, [open, query]) // eslint-disable-line react-hooks/exhaustive-deps

  function moveHighlight(dir: 1 | -1) {
    if (selectableIdxs.length === 0) return
    const pos = selectableIdxs.indexOf(highlight)
    const next = pos === -1 ? 0 : (pos + dir + selectableIdxs.length) % selectableIdxs.length
    setHighlight(selectableIdxs[next])
  }

  function choose(i: CatalogOption) {
    if (!isSelectable(i)) return
    onChange(i.id)
    setQuery("")
    setOpen(false)
  }

  function priceLabel(i: CatalogOption) {
    if (i.kind === "SERVICE") return i.rateType === "HOURLY" ? `${formatCurrency(i.sellPrice)}/hr` : formatCurrency(i.sellPrice)
    return i.quantityOnHand === 0 ? "out of stock" : `in stock: ${i.quantityOnHand}`
  }

  let lastKind: string | null = null

  return (
    <div ref={containerRef} className="relative">
      <input
        type="text"
        value={open ? query : selected?.name ?? ""}
        placeholder={selected && !open ? selected.name : placeholder}
        onFocus={() => setOpen(true)}
        onChange={(e) => { setQuery(e.target.value); setOpen(true) }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); moveHighlight(1) }
          else if (e.key === "ArrowUp") { e.preventDefault(); moveHighlight(-1) }
          else if (e.key === "Enter") { e.preventDefault(); const it = filtered[highlight]; if (it) choose(it) }
          else if (e.key === "Escape") { setOpen(false) }
        }}
        className="w-full px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
      />

      {open && (
        <div ref={listRef} className="absolute left-0 right-0 top-full mt-1 z-50 max-h-60 overflow-y-auto bg-zinc-900 border border-zinc-700 rounded-lg shadow-xl">
          {filtered.length === 0 ? (
            <p className="px-3 py-2 text-xs text-zinc-500">No matches</p>
          ) : (
            filtered.map((i, idx) => {
              const showHeader = i.kind !== lastKind
              lastKind = i.kind
              const selectable = isSelectable(i)
              const active = idx === highlight
              return (
                <div key={i.id}>
                  {showHeader && (
                    <p className="px-3 pt-2 pb-1 text-[10px] font-semibold text-zinc-500 uppercase tracking-wide">
                      {i.kind === "PART" ? "Parts" : "Services"}
                    </p>
                  )}
                  <button
                    type="button"
                    disabled={!selectable}
                    onMouseEnter={() => selectable && setHighlight(idx)}
                    onClick={() => choose(i)}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2 text-left text-sm transition-colors ${
                      !selectable
                        ? "opacity-40 cursor-not-allowed"
                        : active
                        ? "bg-violet-600/30 text-white"
                        : "text-zinc-300 hover:bg-zinc-800"
                    }`}
                  >
                    <span className="truncate">{i.name}</span>
                    <span className={`text-xs flex-shrink-0 ${i.kind === "PART" && i.quantityOnHand === 0 ? "text-red-400" : "text-zinc-500"}`}>
                      {priceLabel(i)}
                    </span>
                  </button>
                </div>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}
