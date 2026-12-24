"use client"

import { useState, useTransition } from "react"
import { setWorkbenchEnabledAction } from "../tickets/workbench-actions"

/** Owner-only switch for the Workbench connection (off by default). */
export function WorkbenchSwitch({ on }: { on: boolean }) {
  const [enabled, setEnabled] = useState(on)
  const [pending, startTransition] = useTransition()
  return (
    <div data-testid="workbench-switch" className="text-sm rounded-xl p-4 border bg-zinc-900 border-zinc-800 text-zinc-300 flex items-start justify-between gap-4">
      <div>
        <p className="font-medium text-zinc-200">Workbench connection</p>
        <p className="text-xs text-zinc-500 mt-1">
          Lets Workbench (the repair tool) link a session to a ticket with a one-time code from the ticket page,
          and post its work report back. Turning it off ends every open Workbench session at once.
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label="Workbench connection"
        disabled={pending}
        onClick={() => startTransition(async () => {
          const next = !enabled
          const r = await setWorkbenchEnabledAction(next)
          if (r.success) setEnabled(next)
        })}
        className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium ${enabled ? "bg-emerald-700 text-white" : "bg-zinc-800 text-zinc-400"} disabled:opacity-50`}
      >
        {enabled ? "On" : "Off"}
      </button>
    </div>
  )
}
