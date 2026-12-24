"use client"

import { useState, useTransition } from "react"
import { Segmented } from "@/components/segmented"
import { appendProblem } from "@/lib/common-problems"
import { addDays, localToday } from "@/lib/service-reminders"

// Tomorrow in the visitor's own time zone (toISOString would give the UTC
// date, which skips a day every evening in the US).
function getMinDate() {
  return addDays(localToday(), 1)
}

function formatTime(t: string) {
  const [h, m] = t.split(":").map(Number)
  const ampm = h >= 12 ? "PM" : "AM"
  const hour = h % 12 || 12
  return `${hour}:${m.toString().padStart(2, "0")} ${ampm}`
}

export function BookingFormClient({
  timeSlots,
  deviceTypes,
  referralSources = [],
  commonProblems = [],
  action,
}: {
  timeSlots: string[]
  deviceTypes: string[]
  referralSources?: string[]
  commonProblems?: string[]
  action: (
    fd: FormData
  ) => Promise<{ success: true; appointmentId: string } | { success: false; error: string }>
}) {
  const [result, setResult] = useState<{ success: true; appointmentId: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [serviceType, setServiceType] = useState("")
  const [issue, setIssue] = useState("")

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      const res = await action(fd)
      if (res.success) {
        setResult(res)
      } else {
        setError(res.error)
      }
    })
  }

  if (result) {
    return (
      <div className="text-center py-6 space-y-3">
        <div className="text-4xl">✅</div>
        <h2 className="text-xl font-bold text-white">Booking Received!</h2>
        <p className="text-zinc-400 text-sm">
          We'll reach out to confirm your appointment shortly.
        </p>
        <p className="text-xs text-zinc-500">
          Your reference: <span className="font-mono text-zinc-300">{result.appointmentId}</span>
        </p>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium text-zinc-400 mb-1">
            Name <span className="text-red-400">*</span>
          </label>
          <input
            name="name"
            required
            className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-zinc-400 mb-1">
            Phone <span className="text-red-400">*</span>
          </label>
          <input
            name="phone"
            type="tel"
            required
            className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-zinc-400 mb-1">Email (optional)</label>
        <input
          name="email"
          type="email"
          className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-zinc-400 mb-1">
          Device type <span className="text-red-400">*</span>
        </label>
        <Segmented
          name="serviceType"
          value={serviceType}
          onChange={setServiceType}
          options={deviceTypes.map((t) => ({ value: t, label: t }))}
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-zinc-400 mb-1">Issue description</label>
        {commonProblems.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-2" data-testid="common-problems">
            {commonProblems.map((p) => (
              <button key={p} type="button" onClick={() => setIssue((t) => appendProblem(t, p))}
                className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded-full text-xs text-zinc-300">
                {p}
              </button>
            ))}
          </div>
        )}
        <textarea
          name="notes"
          value={issue}
          onChange={(e) => setIssue(e.target.value)}
          rows={3}
          placeholder="Describe the problem you're experiencing…"
          className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 resize-none"
        />
      </div>

      {referralSources.length > 0 && (
        <div>
          <label htmlFor="referralSource" className="block text-sm font-medium text-zinc-400 mb-1">How did you hear about us?</label>
          <select id="referralSource" name="referralSource" defaultValue=""
            className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500">
            <option value="">Choose one (optional)</option>
            {referralSources.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium text-zinc-400 mb-1">
            Preferred date <span className="text-red-400">*</span>
          </label>
          <input
            name="appointmentDate"
            type="date"
            required
            min={getMinDate()}
            className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-zinc-400 mb-1">
            Preferred time <span className="text-red-400">*</span>
          </label>
          <select
            name="appointmentTime"
            required
            className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
          >
            <option value="">Select…</option>
            {timeSlots.map((t) => (
              <option key={t} value={t}>{formatTime(t)}</option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <p className="text-sm text-red-400 bg-red-950/40 border border-red-800 rounded-lg px-3 py-2">{error}</p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="w-full py-2.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"
      >
        {pending ? "Submitting…" : "Request Appointment"}
      </button>

      <p className="text-xs text-zinc-600 text-center">
        We'll contact you to confirm the appointment.
      </p>
    </form>
  )
}
