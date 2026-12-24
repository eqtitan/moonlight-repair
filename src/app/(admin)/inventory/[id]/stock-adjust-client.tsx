"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"

export function StockAdjustClient({
  partId,
  currentQty,
  adjustAction,
}: {
  partId: string
  currentQty: number
  adjustAction: (delta: number, reason?: string) => Promise<{ success?: boolean; newQuantity?: number; error?: string }>
}) {
  const [qty, setQty] = useState(currentQty)
  const [delta, setDelta] = useState(1)
  const [reason, setReason] = useState("")
  const [pending, startTransition] = useTransition()
  const router = useRouter()

  function adjust(sign: 1 | -1) {
    startTransition(async () => {
      const result = await adjustAction(sign * delta, reason)
      if (result.newQuantity !== undefined) {
        setQty(result.newQuantity)
        setReason("")
        router.refresh()
      }
    })
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <input
        type="text"
        aria-label="Reason for stock change"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason (optional)"
        maxLength={200}
        className="w-40 px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm placeholder-zinc-500 focus:outline-none"
      />
      <input
        type="number"
        aria-label="How many to add or remove"
        value={delta}
        min={1}
        onChange={(e) => setDelta(Math.max(1, parseInt(e.target.value) || 1))}
        className="w-14 px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm text-center focus:outline-none"
      />
      <button
        onClick={() => adjust(-1)}
        disabled={pending || qty === 0}
        className="px-3 py-1.5 bg-zinc-800 hover:bg-red-900/40 hover:text-red-300 text-zinc-400 text-sm rounded-lg transition-colors disabled:opacity-40"
      >
        −
      </button>
      <button
        onClick={() => adjust(1)}
        disabled={pending}
        className="px-3 py-1.5 bg-zinc-800 hover:bg-emerald-900/40 hover:text-emerald-300 text-zinc-400 text-sm rounded-lg transition-colors"
      >
        +
      </button>
    </div>
  )
}
