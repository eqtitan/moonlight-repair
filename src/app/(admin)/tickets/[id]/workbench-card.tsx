"use client"

import { useEffect, useState, useTransition } from "react"

export type WorkbenchFile = { id: string; label: string; createdAt: Date; size: number }

/** Ticket-page card: start a Workbench session (pairing code) and open its reports. */
export function WorkbenchCard({
  ticketId, enabled, isClosed, files, start,
}: {
  ticketId: string
  enabled: boolean
  isClosed: boolean
  files: WorkbenchFile[]
  start: () => Promise<{ code?: string; expiresAt?: string; error?: string }>
}) {
  const [code, setCode] = useState<{ code: string; expiresAt: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    if (!code) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [code])

  if (!enabled && files.length === 0) return null
  const left = code ? Math.max(0, Math.round((code.expiresAt - now) / 1000)) : 0

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2" data-testid="workbench-card">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-zinc-300">Workbench</h3>
        {enabled && !isClosed && (
          <button
            disabled={pending}
            onClick={() => startTransition(async () => {
              setError(null)
              const r = await start()
              if (r.code && r.expiresAt) setCode({ code: r.code, expiresAt: Date.parse(r.expiresAt) })
              else setError(r.error ?? "Could not start a session")
            })}
            className="text-xs text-violet-400 hover:text-violet-300 disabled:opacity-40"
          >
            {code ? "New code" : "Start Workbench session"}
          </button>
        )}
      </div>

      {code && left > 0 && (
        <div className="rounded-lg bg-zinc-800 p-3 text-center">
          <p className="text-xs text-zinc-400">Type this code into Workbench on the customer&apos;s PC</p>
          <p className="font-mono text-2xl tracking-[0.3em] text-white" data-testid="workbench-code">{code.code.slice(0, 3)} {code.code.slice(3)}</p>
          <p className="text-xs text-zinc-500">Works once · {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} left</p>
        </div>
      )}
      {code && left === 0 && <p className="text-xs text-amber-400">The code expired. Start a new one.</p>}
      {error && <p className="text-xs text-red-400">{error}</p>}

      {files.length === 0
        ? <p className="text-xs text-zinc-600 italic">No Workbench reports yet</p>
        : files.map((f) => (
          <a key={f.id} href={`/api/tickets/${ticketId}/files/${f.id}`} target="_blank" rel="noopener noreferrer"
            className="block text-xs text-violet-400 hover:text-violet-300">
            {f.label} · {new Date(f.createdAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
          </a>
        ))}
    </div>
  )
}
