"use client"

import Link from "next/link"
import { useTransition } from "react"
import type { SetupItem } from "@/lib/setup-checklist"

export function SetupChecklistCard({
  items,
  hidden,
  remindersReady,
  setHidden,
}: {
  items: SetupItem[]
  hidden: boolean
  remindersReady: boolean
  setHidden: (hidden: boolean) => Promise<{ success?: boolean; error?: string }>
}) {
  const [pending, startTransition] = useTransition()
  const done = items.filter((i) => i.done).length
  const toggle = (h: boolean) => startTransition(async () => { await setHidden(h) })

  if (hidden) {
    return (
      <p className="text-xs text-zinc-500" data-testid="setup-checklist-hidden">
        Getting set up: {done} of {items.length} done.{" "}
        <button type="button" onClick={() => toggle(false)} disabled={pending} className="text-violet-400 hover:text-violet-300">Show</button>
      </p>
    )
  }

  return (
    <div className="bg-zinc-900 border border-violet-900/50 rounded-xl p-4 space-y-3" data-testid="setup-checklist">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-zinc-200">
          Getting set up <span className="ml-1 text-zinc-500 font-normal">{done} of {items.length} done</span>
        </h2>
        <button type="button" onClick={() => toggle(true)} disabled={pending} className="text-xs text-zinc-500 hover:text-zinc-300">
          Hide
        </button>
      </div>
      <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden" aria-hidden>
        <div className="h-full bg-violet-600" style={{ width: `${Math.round((done / items.length) * 100)}%` }} />
      </div>
      <ul className="space-y-2">
        {items.map((i) => (
          <li key={i.key} className="flex gap-3 text-sm" data-testid={`setup-${i.key}`} data-done={i.done}>
            <span className={`mt-0.5 h-4 w-4 shrink-0 rounded-full border flex items-center justify-center text-[10px] ${i.done ? "bg-emerald-600 border-emerald-600 text-white" : "border-zinc-600"}`}>
              {i.done ? "✓" : ""}
            </span>
            <div>
              {i.done ? (
                <span className="text-zinc-500 line-through decoration-zinc-700">{i.label}</span>
              ) : (
                <Link href={i.href} className="text-zinc-200 hover:text-violet-300">{i.label}</Link>
              )}
              {!i.done && <p className="text-xs text-zinc-500">{i.hint}</p>}
            </div>
          </li>
        ))}
      </ul>
      {remindersReady && (
        <p className="text-xs text-emerald-300 bg-emerald-950/30 border border-emerald-900/50 rounded-lg px-3 py-2">
          Messages work now, so reminders can go out: switch them on from the{" "}
          <Link href="/reminders" className="underline">Reminders page</Link>.
        </p>
      )}
    </div>
  )
}
