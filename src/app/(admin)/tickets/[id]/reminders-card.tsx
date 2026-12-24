"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  addMonths, localToday, renderReminderMessage, reminderStatus, MAX_MESSAGE_LENGTH,
  type ReminderStatus, type ReminderVars,
} from "@/lib/service-reminders"

export type ReminderRow = {
  id: string
  dueDate: string
  message: string
  sentAt: Date | null
  sentVia: string | null
  cancelledAt: Date | null
  attempts: number
  lastError: string | null
}

export type TemplateOption = { id: string; name: string; message: string; defaultMonths: number }

export const STATUS_LABELS: Record<ReminderStatus, { text: string; cls: string }> = {
  upcoming: { text: "Scheduled", cls: "text-zinc-400" },
  due: { text: "Due", cls: "text-amber-400" },
  missed: { text: "Missed (over 2 weeks late)", cls: "text-amber-400" },
  sent: { text: "Sent", cls: "text-emerald-400" },
  failed: { text: "Failed", cls: "text-red-400" },
  cancelled: { text: "Cancelled", cls: "text-zinc-600" },
}

function prettyDate(d: string) {
  const [y, m, day] = d.split("-").map(Number)
  return new Date(y, m - 1, day).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
}

export function RemindersCard({
  reminders, templates, vars, reachNote, isClosed, today, addReminder, cancelReminder,
}: {
  reminders: ReminderRow[]
  templates: TemplateOption[]
  vars: ReminderVars
  reachNote: string | null
  isClosed: boolean
  /** The server's date, for statuses (the picker uses the browser's own date). */
  today: string
  addReminder: (templateId: string, dueDate: string, message: string) => Promise<{ success?: boolean; error?: string }>
  cancelReminder: (id: string) => Promise<{ success?: boolean; error?: string }>
}) {
  const first = templates[0]
  const [showForm, setShowForm] = useState(false)
  const [templateId, setTemplateId] = useState(first?.id ?? "")
  const [dueDate, setDueDate] = useState("")
  const [message, setMessage] = useState(first ? renderReminderMessage(first.message, vars) : "")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const router = useRouter()

  function pickTemplate(id: string) {
    setTemplateId(id)
    const t = templates.find((x) => x.id === id)
    if (t) {
      setMessage(renderReminderMessage(t.message, vars))
      setDueDate(addMonths(localToday(), t.defaultMonths))
    }
  }

  function run(fn: () => Promise<{ error?: string }>, after?: () => void) {
    setError(null)
    startTransition(async () => {
      const r = await fn()
      if (r.error) { setError(r.error); return }
      after?.()
      router.refresh()
    })
  }

  const pendingCount = reminders.filter((r) => !r.sentAt && !r.cancelledAt).length

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2" data-testid="reminders-card">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-zinc-300">Service reminders</h3>
        {!showForm && (
          <button onClick={() => { pickTemplate(templateId); if (!templateId) setDueDate(addMonths(localToday(), 6)); setShowForm(true) }} className="text-xs text-violet-400 hover:text-violet-300">+ Remind in…</button>
        )}
      </div>

      {isClosed && pendingCount === 0 && !showForm && (
        <p className="text-xs text-zinc-500">Want to bring this customer back? Set a tune-up or cleaning reminder.</p>
      )}

      {showForm && (
        <div className="space-y-2 border-t border-zinc-800 pt-2">
          {templates.length > 0 && (
            <select aria-label="Reminder template" value={templateId} onChange={(e) => pickTemplate(e.target.value)}
              className="w-full px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded text-white text-sm focus:outline-none">
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              <option value="">Custom message</option>
            </select>
          )}
          <div className="flex flex-wrap gap-1.5 items-center">
            {[3, 6, 12].map((m) => (
              <button key={m} type="button" onClick={() => setDueDate(addMonths(localToday(), m))}
                className={`px-2 py-1 text-xs rounded border ${dueDate === addMonths(localToday(), m) ? "bg-violet-600 border-violet-500 text-white" : "bg-zinc-800 border-zinc-700 text-zinc-300"}`}>
                {m} months
              </button>
            ))}
            <input aria-label="Reminder date" type="date" value={dueDate} min={localToday()} onChange={(e) => setDueDate(e.target.value)}
              className="px-2 py-1 bg-zinc-800 border border-zinc-700 rounded text-white text-xs focus:outline-none" />
          </div>
          <textarea aria-label="Reminder message" rows={3} value={message} maxLength={MAX_MESSAGE_LENGTH}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded text-white text-sm focus:outline-none resize-none" />
          {reachNote && <p className="text-xs text-amber-400">{reachNote}. It will wait until it can be sent.</p>}
          <div className="flex gap-2">
            <button disabled={pending || !message.trim() || !dueDate}
              onClick={() => run(() => addReminder(templateId, dueDate, message), () => setShowForm(false))}
              className="flex-1 py-1.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs rounded-lg">Save reminder</button>
            <button onClick={() => { setShowForm(false); setError(null) }} className="px-2 py-1.5 bg-zinc-800 text-zinc-400 text-xs rounded-lg">✕</button>
          </div>
        </div>
      )}

      {reminders.length === 0 && !showForm && !isClosed && <p className="text-xs text-zinc-600 italic">No reminders set</p>}

      {reminders.map((r) => {
        const status = reminderStatus(r, today)
        const label = STATUS_LABELS[status]
        const open = status === "upcoming" || status === "due" || status === "missed"
        return (
          <div key={r.id} className="text-sm border-t border-zinc-800 pt-2">
            <div className="flex justify-between items-center">
              <span className="text-zinc-300">{prettyDate(r.dueDate)} <span className={`text-xs ${label.cls}`}>{label.text}{r.sentVia ? ` · ${r.sentVia.replace(",", " + ")}` : ""}</span></span>
              {open && (
                <button disabled={pending} onClick={() => { if (confirm("Cancel this reminder?")) run(() => cancelReminder(r.id)) }}
                  className="text-xs text-zinc-500 hover:text-red-400 disabled:opacity-40">Cancel</button>
              )}
            </div>
            <p className="text-xs text-zinc-500 whitespace-pre-line">{r.message}</p>
            {status === "failed" && r.lastError && <p className="text-xs text-red-400">{r.lastError}</p>}
          </div>
        )
      })}
      {reminders.length > 0 && <Link href="/reminders" className="block text-xs text-violet-400 hover:text-violet-300 pt-1">All reminders →</Link>}
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  )
}
