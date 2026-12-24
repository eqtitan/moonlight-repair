"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { formatDateTime } from "@/lib/utils"
import type { ChannelsReady, ReminderStatus } from "@/lib/service-reminders"
import { STATUS_LABELS } from "../tickets/[id]/reminders-card"

export type ListRow = {
  id: string
  dueDate: string
  message: string
  status: ReminderStatus
  sentAt: Date | null
  sentVia: string | null
  lastError: string | null
  customerId: string
  customerName: string
  ticketId: string | null
  ticketCode: string | null
  reachNote: string | null
}

type Template = { id: string; name: string; message: string; defaultMonths: number; active: boolean }
type Result = { success?: boolean; error?: string; via?: string }

const input = "w-full px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded text-white text-sm focus:outline-none"

function prettyDate(d: string) {
  const [y, m, day] = d.split("-").map(Number)
  return new Date(y, m - 1, day).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
}

export function RemindersClient({
  open, done, templates, enabled, ready, canManage, setEnabled, cancel, sendNow, saveTemplate,
}: {
  open: ListRow[]
  done: ListRow[]
  templates: Template[]
  enabled: boolean
  ready: ChannelsReady
  canManage: boolean
  setEnabled: (on: boolean) => Promise<Result>
  cancel: (id: string) => Promise<Result>
  sendNow: (id: string) => Promise<Result>
  saveTemplate: (fd: FormData) => Promise<Result>
}) {
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const router = useRouter()

  function run(fn: () => Promise<Result>, okText?: (r: Result) => string) {
    setMessage(null)
    startTransition(async () => {
      const r = await fn()
      if (r.error) setMessage({ ok: false, text: r.error })
      else if (okText) setMessage({ ok: true, text: okText(r) })
      router.refresh()
    })
  }

  const channelText = ready.sms && ready.email ? "Texts and email are set up."
    : ready.sms ? "Texts are set up; email isn't."
    : ready.email ? "Email is set up; texts (Twilio) aren't."
    : "Neither texts (Twilio) nor email (SMTP) is set up in Settings → Integrations, so nothing can be sent yet."

  return (
    <div className="space-y-6 max-w-4xl">
      <h1 className="text-xl font-bold text-white">Service reminders</h1>

      <div className={`border rounded-xl p-4 flex items-start justify-between gap-4 ${enabled ? "bg-emerald-950/30 border-emerald-900" : "bg-zinc-900 border-zinc-800"}`} data-testid="reminders-sending">
        <div className="text-sm space-y-1">
          <p className="text-white font-medium">Automatic sending is {enabled ? "on" : "off"}</p>
          <p className="text-zinc-400">
            {enabled
              ? "Each morning, due reminders and tomorrow's appointment reminders go out by text (if the customer opted in) and email."
              : "Nothing is sent automatically, including appointment reminders. Reminders still get saved and wait here."}
          </p>
          <p className="text-zinc-500 text-xs">{channelText}</p>
        </div>
        {canManage && (
          <button disabled={pending} onClick={() => run(() => setEnabled(!enabled))}
            className={`shrink-0 px-3 py-1.5 text-sm rounded-lg disabled:opacity-40 ${enabled ? "bg-zinc-800 hover:bg-zinc-700 text-zinc-200" : "bg-violet-600 hover:bg-violet-500 text-white"}`}>
            {enabled ? "Turn sending off" : "Turn sending on"}
          </button>
        )}
      </div>

      {message && <p className={`text-sm ${message.ok ? "text-emerald-400" : "text-red-400"}`}>{message.text}</p>}

      <Section title={`Scheduled and due (${open.length})`} empty="No reminders waiting. Add one from a ticket with “Remind in…”." rows={open}
        actions={(r) => (
          <>
            {canManage && (
              <button disabled={pending} onClick={() => run(() => sendNow(r.id), (x) => `Sent by ${x.via?.replace(",", " and ")}`)}
                className="text-xs text-violet-400 hover:text-violet-300 disabled:opacity-40">Send now</button>
            )}
            <button disabled={pending} onClick={() => { if (confirm("Cancel this reminder?")) run(() => cancel(r.id)) }}
              className="text-xs text-zinc-500 hover:text-red-400 disabled:opacity-40">Cancel</button>
          </>
        )} />

      <Section title="Sent and cancelled (latest 50)" empty="Nothing sent yet." rows={done} />

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3" data-testid="reminder-templates">
        <div>
          <h2 className="text-sm font-semibold text-zinc-300">Templates</h2>
          <p className="text-xs text-zinc-500">{"{first}"} {"{device}"} {"{business}"} and {"{phone}"} are filled in when a reminder is added to a ticket. Staff can still edit the text before saving.</p>
        </div>
        {templates.map((t) => <TemplateForm key={t.id} t={t} canManage={canManage} pending={pending} save={(fd) => run(() => saveTemplate(fd), () => "Template saved")} />)}
        {canManage && <TemplateForm canManage pending={pending} save={(fd) => run(() => saveTemplate(fd), () => "Template added")} />}
      </div>
    </div>
  )
}

function Section({ title, empty, rows, actions }: { title: string; empty: string; rows: ListRow[]; actions?: (r: ListRow) => React.ReactNode }) {
  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2">
      <h2 className="text-sm font-semibold text-zinc-300">{title}</h2>
      {rows.length === 0 && <p className="text-xs text-zinc-600 italic">{empty}</p>}
      {rows.map((r) => {
        const label = STATUS_LABELS[r.status]
        return (
          <div key={r.id} className="border-t border-zinc-800 pt-2 text-sm" data-testid="reminder-row">
            <div className="flex flex-wrap justify-between gap-2">
              <span className="text-zinc-200">
                {prettyDate(r.dueDate)} · <Link href={`/customers/${r.customerId}`} className="text-violet-300 hover:text-violet-200">{r.customerName}</Link>
                {r.ticketCode && <> · <Link href={`/tickets/${r.ticketId}`} className="text-zinc-400 hover:text-zinc-200 font-mono text-xs">{r.ticketCode}</Link></>}
                {" "}<span className={`text-xs ${label.cls}`}>{label.text}{r.sentVia ? ` by ${r.sentVia.replace(",", " + ")}` : ""}{r.sentAt ? ` ${formatDateTime(r.sentAt)}` : ""}</span>
              </span>
              {actions && <span className="flex gap-3">{actions(r)}</span>}
            </div>
            <p className="text-xs text-zinc-500 whitespace-pre-line">{r.message}</p>
            {r.status !== "sent" && r.status !== "cancelled" && r.reachNote && <p className="text-xs text-amber-400">{r.reachNote}</p>}
            {r.lastError && r.status !== "sent" && <p className="text-xs text-red-400">Last try: {r.lastError}</p>}
          </div>
        )
      })}
    </div>
  )
}

function TemplateForm({ t, canManage, pending, save }: { t?: Template; canManage: boolean; pending: boolean; save: (fd: FormData) => void }) {
  if (!canManage) {
    return t ? (
      <div className="border-t border-zinc-800 pt-2 text-sm">
        <p className="text-zinc-200">{t.name} <span className="text-xs text-zinc-500">{t.defaultMonths} months{t.active ? "" : " · retired"}</span></p>
        <p className="text-xs text-zinc-500">{t.message}</p>
      </div>
    ) : null
  }
  return (
    <form action={save} className="border-t border-zinc-800 pt-3 grid gap-2 sm:grid-cols-[1fr_6rem]" aria-label={t ? `Template ${t.name}` : "New template"}>
      {t && <input type="hidden" name="id" value={t.id} />}
      <input name="name" defaultValue={t?.name} placeholder="New template name" aria-label="Template name" className={input} required />
      <label className="flex items-center gap-1 text-xs text-zinc-400">
        <input name="defaultMonths" type="number" min={1} max={60} defaultValue={t?.defaultMonths ?? 6} aria-label="Months" className={`${input} w-14`} /> mo
      </label>
      <textarea name="message" defaultValue={t?.message} rows={2} aria-label="Template message" placeholder="Hi {first}, …" className={`${input} sm:col-span-2 resize-none`} required />
      <div className="flex items-center justify-between sm:col-span-2">
        {t ? (
          <label className="flex items-center gap-2 text-xs text-zinc-400">
            <input type="checkbox" name="active" defaultChecked={t.active} /> In use
          </label>
        ) : <input type="hidden" name="active" value="on" />}
        <button disabled={pending} className="px-3 py-1 bg-zinc-700 hover:bg-zinc-600 disabled:opacity-40 text-zinc-100 text-xs rounded-lg">{t ? "Save" : "Add template"}</button>
      </div>
    </form>
  )
}
