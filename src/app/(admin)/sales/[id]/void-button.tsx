"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"

export function VoidSaleButton({ onVoid }: { onVoid: () => Promise<{ success?: boolean; error?: string }> }) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!confirm("Void this sale? Stock will be restored for any physical parts sold.")) return
          startTransition(async () => {
            const result = await onVoid()
            if (result.error) setError(result.error)
            else router.refresh()
          })
        }}
        className="px-3 py-1.5 bg-zinc-800 hover:bg-red-900/40 hover:text-red-300 text-zinc-400 text-xs rounded-lg transition-colors disabled:opacity-50"
      >
        {pending ? "Voiding…" : "Void sale"}
      </button>
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  )
}
