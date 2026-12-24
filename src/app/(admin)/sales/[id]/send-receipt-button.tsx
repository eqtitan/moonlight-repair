"use client"

import { useState, useTransition } from "react"

export function SendReceiptButton({
  canEmail,
  canSms,
  onSend,
}: {
  canEmail: boolean
  canSms: boolean
  onSend: (channel: "email" | "sms") => Promise<{ success?: boolean; error?: string }>
}) {
  const [pending, startTransition] = useTransition()
  const [sendingChannel, setSendingChannel] = useState<"email" | "sms" | null>(null)
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null)

  if (!canEmail && !canSms) return null

  function send(channel: "email" | "sms") {
    setSendingChannel(channel)
    setMessage(null)
    startTransition(async () => {
      const result = await onSend(channel)
      if (result.error) setMessage({ type: "error", text: result.error })
      else setMessage({ type: "ok", text: `Receipt sent via ${channel === "email" ? "email" : "text"}.` })
    })
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2">
        {canEmail && (
          <button
            type="button"
            disabled={pending}
            onClick={() => send("email")}
            className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-sm font-medium rounded-lg transition-colors disabled:opacity-50"
          >
            {pending && sendingChannel === "email" ? "Sending…" : "Email receipt"}
          </button>
        )}
        {canSms && (
          <button
            type="button"
            disabled={pending}
            onClick={() => send("sms")}
            className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-sm font-medium rounded-lg transition-colors disabled:opacity-50"
          >
            {pending && sendingChannel === "sms" ? "Sending…" : "Text receipt"}
          </button>
        )}
      </div>
      {message && (
        <p className={`text-xs ${message.type === "error" ? "text-red-400" : "text-emerald-400"}`}>{message.text}</p>
      )}
    </div>
  )
}
