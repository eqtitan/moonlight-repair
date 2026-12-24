"use client"

import { useTransition } from "react"

export function DeleteChecklistButton({
  name,
  onDelete,
}: {
  name: string
  onDelete: () => Promise<void>
}) {
  const [pending, startTransition] = useTransition()

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (!confirm(`Delete checklist "${name}"? This won't affect tickets that already have it attached.`)) return
        startTransition(async () => { await onDelete() })
      }}
      className="text-xs text-red-400 hover:text-red-300 disabled:opacity-50"
    >
      {pending ? "Deleting…" : "Delete checklist"}
    </button>
  )
}
