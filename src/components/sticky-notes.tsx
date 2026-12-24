"use client"

import { useEffect, useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { localToday } from "@/lib/service-reminders"
import { NOTE_KINDS, NOTE_KIND_LABELS, MAX_NOTE_LENGTH, noteUrgency, sortNotes, type NoteKind } from "@/lib/sticky-notes"

export type NoteRow = {
  id: string
  body: string
  kind: string
  dueDate: string | null
  createdAt: Date
  createdBy: string | null
  assignedTo: { name: string } | null
  ticket: { id: string; ticketCode: string } | null
  customer: { id: string; name: string } | null
}

type Result = { success?: boolean; error?: string }
type AddInput = { body: string; kind: string; dueDate: string; assignedToId: string; ticketCode?: string }

const KIND_STYLES: Record<string, string> = {
  CALLBACK: "bg-sky-900/50 text-sky-300",
  ORDER: "bg-orange-900/50 text-orange-300",
  PICKUP: "bg-teal-900/50 text-teal-300",
  OTHER: "bg-zinc-800 text-zinc-400",
}

const field = "px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded text-white text-sm focus:outline-none"

function prettyDate(d: string) {
  const [y, m, day] = d.split("-").map(Number)
  return new Date(y, m - 1, day).toLocaleDateString("en-US", { month: "short", day: "numeric" })
}

/**
 * The shop board: open sticky notes, overdue first. Used on the dashboard
 * (with a ticket-code field) and on a ticket (notes linked to it).
 */
export function StickyNotes({
  title, notes, technicians, serverToday, showLinks, askTicketCode, emptyText, add, setDone,
}: {
  title: string
  notes: NoteRow[]
  technicians: { id: string; name: string }[]
  /** The server's date; replaced by the browser's own date after load (the server may be on UTC). */
  serverToday: string
  showLinks: boolean
  askTicketCode: boolean
  emptyText: string
  add: (input: AddInput) => Promise<Result>
  setDone: (id: string, done: boolean) => Promise<Result>
}) {
  const [today, setToday] = useState(serverToday)
  useEffect(() => setToday(localToday()), [])
  const [showForm, setShowForm] = useState(false)
  const [body, setBody] = useState("")
  const [kind, setKind] = useState<NoteKind>("OTHER")
  const [dueDate, setDueDate] = useState("")
  const [assignedToId, setAssignedToId] = useState("")
  const [ticketCode, setTicketCode] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [justDone, setJustDone] = useState<{ id: string; body: string } | null>(null)
  const [pending, startTransition] = useTransition()
  const router = useRouter()

  function run(fn: () => Promise<Result>, after?: () => void) {
    setError(null)
    startTransition(async () => {
      const r = await fn()
      if (r.error) { setError(r.error); return }
      after?.()
      router.refresh()
    })
  }

  function reset() {
    setShowForm(false); setBody(""); setKind("OTHER"); setDueDate(""); setAssignedToId(""); setTicketCode("")
  }

  const sorted = sortNotes(notes, today)
  const overdue = sorted.filter((n) => noteUrgency(n.dueDate, today) === "overdue").length

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2" data-testid="sticky-notes">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-zinc-300">
          {title}
          {overdue > 0 && <span className="ml-2 text-xs font-medium text-red-400">{overdue} overdue</span>}
        </h2>
        {!showForm && (
          <button onClick={() => setShowForm(true)} className="text-xs text-violet-400 hover:text-violet-300">+ Add note</button>
        )}
      </div>

      {showForm && (
        <div className="space-y-2 border-t border-zinc-800 pt-2">
          <textarea aria-label="Note" rows={2} value={body} maxLength={MAX_NOTE_LENGTH} autoFocus
            onChange={(e) => setBody(e.target.value)} placeholder="Call Smith about the quote, order RAM…"
            className={`${field} w-full resize-none`} />
          <div className="flex flex-wrap gap-2">
            <select aria-label="Note type" value={kind} onChange={(e) => setKind(e.target.value as NoteKind)} className={field}>
              {NOTE_KINDS.map((k) => <option key={k} value={k}>{NOTE_KIND_LABELS[k]}</option>)}
            </select>
            <input aria-label="Due date" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={field} />
            {technicians.length > 0 && (
              <select aria-label="For" value={assignedToId} onChange={(e) => setAssignedToId(e.target.value)} className={field}>
                <option value="">Anyone</option>
                {technicians.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            )}
            {askTicketCode && (
              <input aria-label="Ticket code" value={ticketCode} onChange={(e) => setTicketCode(e.target.value)}
                placeholder="Ticket code (optional)" className={`${field} w-48 font-mono text-xs`} />
            )}
          </div>
          <div className="flex gap-2">
            <button disabled={pending || !body.trim()}
              onClick={() => run(() => add({ body, kind, dueDate, assignedToId, ticketCode }), reset)}
              className="flex-1 py-1.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs rounded-lg">Save note</button>
            <button onClick={() => { reset(); setError(null) }} className="px-2 py-1.5 bg-zinc-800 text-zinc-400 text-xs rounded-lg">✕</button>
          </div>
        </div>
      )}

      {sorted.length === 0 && !showForm && <p className="text-xs text-zinc-600 italic">{emptyText}</p>}

      <div className="grid gap-2 sm:grid-cols-2">
        {sorted.map((n) => {
          const u = noteUrgency(n.dueDate, today)
          const border = u === "overdue" ? "border-red-700 bg-red-950/30" : u === "today" ? "border-amber-700 bg-amber-950/20" : "border-zinc-800 bg-zinc-950/40"
          return (
            <div key={n.id} className={`border rounded-lg p-2.5 text-sm flex gap-2 ${border}`} data-testid="sticky-note">
              <input type="checkbox" aria-label={`Done: ${n.body}`} disabled={pending}
                onChange={() => run(() => setDone(n.id, true), () => setJustDone({ id: n.id, body: n.body }))}
                className="mt-0.5 w-4 h-4 accent-violet-500 shrink-0" />
              <div className="min-w-0 space-y-1">
                <p className="text-zinc-200 whitespace-pre-line break-words">{n.body}</p>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500">
                  <span className={`px-1.5 py-0.5 rounded ${KIND_STYLES[n.kind] ?? KIND_STYLES.OTHER}`}>{NOTE_KIND_LABELS[n.kind as NoteKind] ?? n.kind}</span>
                  {n.dueDate && (
                    <span className={u === "overdue" ? "text-red-400 font-medium" : u === "today" ? "text-amber-400 font-medium" : ""}>
                      {u === "overdue" ? "Overdue · " : u === "today" ? "Today · " : "Due "}{prettyDate(n.dueDate)}
                    </span>
                  )}
                  {n.assignedTo && <span>→ {n.assignedTo.name}</span>}
                  {showLinks && n.ticket && <Link href={`/tickets/${n.ticket.id}`} className="font-mono text-violet-400 hover:text-violet-300">{n.ticket.ticketCode}</Link>}
                  {showLinks && n.customer && <Link href={`/customers/${n.customer.id}`} className="text-violet-400 hover:text-violet-300">{n.customer.name}</Link>}
                  {n.createdBy && <span className="text-zinc-600">by {n.createdBy}</span>}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {justDone && (
        <p className="text-xs text-zinc-500">
          Done: {justDone.body.slice(0, 40)}{justDone.body.length > 40 ? "…" : ""}{" "}
          <button disabled={pending} onClick={() => run(() => setDone(justDone.id, false), () => setJustDone(null))}
            className="text-violet-400 hover:text-violet-300">Undo</button>
        </p>
      )}
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  )
}
