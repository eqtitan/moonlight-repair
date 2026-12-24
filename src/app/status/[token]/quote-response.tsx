"use client"

import { useState, useTransition } from "react"
import { respondToQuoteAction } from "./actions"

export function QuoteResponse({ ticketCode }: { ticketCode: string }) {
  const [pending, startTransition] = useTransition()
  const [result, setResult] = useState<"APPROVED" | "CANCELLED" | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmDecline, setConfirmDecline] = useState(false)

  function respond(decision: "approve" | "decline") {
    setError(null)
    startTransition(async () => {
      const r = await respondToQuoteAction(ticketCode, decision)
      if (r.error) setError(r.error)
      else if (r.status) setResult(r.status as "APPROVED" | "CANCELLED")
    })
  }

  if (result === "APPROVED") {
    return (
      <div className="bg-emerald-950/40 border border-emerald-700/40 rounded-xl p-5 text-center">
        <p className="text-emerald-300 font-semibold">✅ Quote approved — thank you!</p>
        <p className="text-sm text-emerald-500/80 mt-1">We&apos;ll begin your repair shortly.</p>
      </div>
    )
  }
  if (result === "CANCELLED") {
    return (
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 text-center">
        <p className="text-zinc-300 font-semibold">Quote declined</p>
        <p className="text-sm text-zinc-500 mt-1">We&apos;ve let the shop know. Contact us if you change your mind.</p>
      </div>
    )
  }

  return (
    <div className="bg-zinc-900 border border-violet-800/50 rounded-xl p-5 space-y-3">
      <p className="text-sm text-zinc-300 text-center">Ready to proceed with the repair?</p>
      <div className="flex gap-2">
        <button
          onClick={() => respond("approve")}
          disabled={pending}
          className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
        >
          {pending ? "…" : "Approve quote"}
        </button>
        {confirmDecline ? (
          <button
            onClick={() => respond("decline")}
            disabled={pending}
            className="flex-1 py-2.5 bg-red-700 hover:bg-red-600 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
          >
            {pending ? "…" : "Confirm decline"}
          </button>
        ) : (
          <button
            onClick={() => setConfirmDecline(true)}
            disabled={pending}
            className="flex-1 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-sm font-medium rounded-lg transition-colors"
          >
            Decline
          </button>
        )}
      </div>
      {error && <p className="text-sm text-red-400 text-center">{error}</p>}
    </div>
  )
}
