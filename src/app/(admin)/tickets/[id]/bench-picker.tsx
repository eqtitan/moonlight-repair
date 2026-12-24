"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { benchStyle } from "@/lib/benches"

export type BenchOption = { id: string; name: string; color: string; active: boolean }

/** Where the machine physically is. Retired benches only show if this ticket is on one. */
export function BenchPicker({
  benches, currentId, setBench,
}: {
  benches: BenchOption[]
  currentId: string | null
  setBench: (benchId: string) => Promise<{ success?: boolean; error?: string }>
}) {
  const [value, setValue] = useState(currentId ?? "")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const router = useRouter()
  const options = benches.filter((b) => b.active || b.id === currentId)
  const current = benches.find((b) => b.id === value)

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2" data-testid="bench-picker">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-zinc-300">Location</h3>
        {current && (
          <span className={`text-xs px-2 py-0.5 rounded-full border ${benchStyle(current.color).chip}`}>{current.name}</span>
        )}
      </div>
      <select aria-label="Bench or shelf" value={value} disabled={pending}
        onChange={(e) => {
          const next = e.target.value
          const prev = value
          setValue(next); setError(null)
          startTransition(async () => {
            const r = await setBench(next)
            if (r.error) { setValue(prev); setError(r.error); return }
            router.refresh()
          })
        }}
        className="w-full px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded text-white text-sm focus:outline-none disabled:opacity-60">
        <option value="">— Not set —</option>
        {options.map((b) => <option key={b.id} value={b.id}>{b.name}{b.active ? "" : " (retired)"}</option>)}
      </select>
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  )
}
