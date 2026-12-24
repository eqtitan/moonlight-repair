"use client"

import { useState, useTransition } from "react"

/**
 * "Send test" row for an integration card. Sits inside the settings <form>,
 * so every control here is type="button" and never submits the form.
 */
export function TestSend({
  kind,
  defaultTo,
  configured,
  send,
}: {
  kind: "email" | "sms"
  defaultTo: string
  configured: boolean
  send: (to: string) => Promise<{ success: true; to: string } | { error: string }>
}) {
  const [to, setTo] = useState(defaultTo)
  const [pending, startTransition] = useTransition()
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const label = kind === "email" ? "Send test email" : "Send test text"

  function run() {
    setResult(null)
    startTransition(async () => {
      try {
        const r = await send(to)
        if ("error" in r) setResult({ ok: false, text: r.error })
        else setResult({ ok: true, text: kind === "email" ? `Sent to ${r.to}. Check that inbox (and spam).` : `Sent to ${r.to}. It should arrive within a minute.` })
      } catch {
        setResult({ ok: false, text: "Couldn't run the test. Reload the page and try again." })
      }
    })
  }

  return (
    <div className="border-t border-zinc-800 pt-3 space-y-2" data-testid={`test-send-${kind}`}>
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex-1 min-w-48">
          <label htmlFor={`test-send-${kind}-to`} className="block text-xs font-medium text-zinc-500 mb-1">
            {kind === "email" ? "Send a test to" : "Text a test to"}
          </label>
          <input
            id={`test-send-${kind}-to`}
            // No name: not part of the saved settings.
            type={kind === "email" ? "email" : "tel"}
            value={to}
            onChange={(e) => setTo(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (!pending) run() } }}
            placeholder={kind === "email" ? "you@example.com" : "(555) 555-0100"}
            className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-500 text-sm"
          />
        </div>
        <button
          type="button"
          onClick={run}
          disabled={pending}
          className="px-3 py-2 bg-zinc-700 hover:bg-zinc-600 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"
        >
          {pending ? "Sending…" : label}
        </button>
      </div>
      <p className="text-xs text-zinc-600">
        {configured ? "Uses the saved settings: save changes above first." : "Save the settings above, then send a test."}
      </p>
      {result && (
        <p role="status" className={`text-sm rounded-lg px-3 py-2 ${result.ok ? "bg-emerald-950/50 text-emerald-300 border border-emerald-900" : "bg-red-950/50 text-red-300 border border-red-900"}`}>
          {result.text}
        </p>
      )}
    </div>
  )
}
