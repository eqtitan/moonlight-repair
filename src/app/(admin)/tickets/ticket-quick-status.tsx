"use client"

import { useState, useTransition } from "react"
import type { TicketStatus } from "@/generated/prisma/enums"
import { advanceTicketStatusAction } from "./actions"

const NEXT_STATUS: Partial<Record<TicketStatus, TicketStatus>> = {
  INTAKE: "DIAGNOSE",
  DIAGNOSE: "QUOTE_SENT",
  QUOTE_SENT: "APPROVED",
  APPROVED: "IN_REPAIR",
  IN_REPAIR: "READY",
  READY: "CLOSED",
}

const STATUS_LABELS: Record<string, string> = {
  INTAKE: "Intake", DIAGNOSE: "Diagnose", QUOTE_SENT: "Quote Sent",
  APPROVED: "Approved", IN_REPAIR: "In Repair", READY: "Ready",
  CLOSED: "Closed", CANCELLED: "Cancelled",
}

const STATUS_COLORS: Record<string, string> = {
  INTAKE: "bg-zinc-700 text-zinc-300",
  DIAGNOSE: "bg-blue-900/60 text-blue-300",
  QUOTE_SENT: "bg-yellow-900/60 text-yellow-300",
  APPROVED: "bg-emerald-900/60 text-emerald-300",
  IN_REPAIR: "bg-violet-900/60 text-violet-300",
  READY: "bg-teal-900/60 text-teal-300",
  CLOSED: "bg-zinc-800 text-zinc-500",
  CANCELLED: "bg-red-900/60 text-red-300",
}

export function TicketQuickStatus({
  ticketId,
  initialStatus,
}: {
  ticketId: string
  initialStatus: TicketStatus
}) {
  const [status, setStatus] = useState<TicketStatus>(initialStatus)
  const [pending, startTransition] = useTransition()
  const nextStatus = NEXT_STATUS[status]

  function advance() {
    if (!nextStatus) return
    startTransition(async () => {
      const r = await advanceTicketStatusAction(ticketId, nextStatus)
      if (r.success) setStatus(nextStatus)
    })
  }

  return (
    <div className="flex items-center gap-1.5">
      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLORS[status] ?? ""}`}>
        {STATUS_LABELS[status] ?? status}
      </span>
      {nextStatus && (
        <button
          onClick={advance}
          disabled={pending}
          title={`Advance to ${STATUS_LABELS[nextStatus]}`}
          className="text-zinc-600 hover:text-violet-400 text-xs transition-colors disabled:opacity-40"
        >
          →
        </button>
      )}
    </div>
  )
}
