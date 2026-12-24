"use client"

import { useState, useTransition } from "react"
import Link from "next/link"

const STATUS_COLORS: Record<string, string> = {
  PENDING: "bg-yellow-900/60 text-yellow-300",
  CONFIRMED: "bg-emerald-900/60 text-emerald-300",
  COMPLETED: "bg-zinc-800 text-zinc-500",
  CANCELLED: "bg-red-900/60 text-red-300",
}

type Appointment = {
  id: string
  guestName: string | null
  guestPhone: string | null
  guestEmail: string | null
  serviceType: string
  notes: string | null
  appointmentDate: string
  appointmentTime: string
  status: string
  customer: { id: string; name: string } | null
}

function formatApptTime(t: string) {
  const [h, m] = t.split(":").map(Number)
  const ampm = h >= 12 ? "PM" : "AM"
  return `${h % 12 || 12}:${m.toString().padStart(2, "0")} ${ampm}`
}

function formatApptDate(d: string) {
  return new Date(d + "T12:00:00").toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  })
}

export function AppointmentsClient({
  appointments,
  past,
  onConfirm,
  onCancel,
  onComplete,
}: {
  appointments: Appointment[]
  past: Appointment[]
  onConfirm: (id: string) => Promise<{ success: boolean }>
  onCancel: (id: string) => Promise<{ success: boolean }>
  onComplete: (id: string) => Promise<{ success: boolean }>
}) {
  const [list, setList] = useState(appointments)
  const [showPast, setShowPast] = useState(false)
  const [pending, startTransition] = useTransition()

  function act(id: string, fn: (id: string) => Promise<{ success: boolean }>, newStatus: string) {
    startTransition(async () => {
      await fn(id)
      setList((prev) => prev.filter((a) => a.id !== id))
    })
  }

  // Group by date
  const grouped = list.reduce<Record<string, Appointment[]>>((acc, a) => {
    if (!acc[a.appointmentDate]) acc[a.appointmentDate] = []
    acc[a.appointmentDate].push(a)
    return acc
  }, {})

  const dates = Object.keys(grouped).sort()

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">Appointments</h1>
        <a
          href="/book"
          target="_blank"
          className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs rounded-lg transition-colors"
        >
          Booking page ↗
        </a>
      </div>

      {list.length === 0 ? (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl py-12 text-center text-zinc-500">
          No upcoming appointments
        </div>
      ) : (
        <div className="space-y-6">
          {dates.map((date) => (
            <div key={date}>
              <h2 className="text-sm font-semibold text-zinc-400 mb-2">{formatApptDate(date)}</h2>
              <div className="space-y-2">
                {grouped[date].map((appt) => (
                  <AppointmentCard
                    key={appt.id}
                    appt={appt}
                    onConfirm={() => act(appt.id, onConfirm, "CONFIRMED")}
                    onCancel={() => act(appt.id, onCancel, "CANCELLED")}
                    onComplete={() => act(appt.id, onComplete, "COMPLETED")}
                    pending={pending}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Past appointments toggle */}
      <div>
        <button
          onClick={() => setShowPast(!showPast)}
          className="text-sm text-zinc-500 hover:text-zinc-300"
        >
          {showPast ? "Hide" : "Show"} past appointments ({past.length})
        </button>
        {showPast && past.length > 0 && (
          <div className="mt-3 space-y-2">
            {past.map((appt) => (
              <div key={appt.id} className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-3 flex items-center justify-between opacity-60">
                <div>
                  <p className="text-sm text-zinc-300">{appt.guestName ?? appt.customer?.name}</p>
                  <p className="text-xs text-zinc-500">{formatApptDate(appt.appointmentDate)} at {formatApptTime(appt.appointmentTime)} · {appt.serviceType}</p>
                </div>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLORS[appt.status] ?? ""}`}>
                  {appt.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function AppointmentCard({
  appt,
  onConfirm,
  onCancel,
  onComplete,
  pending,
}: {
  appt: Appointment
  onConfirm: () => void
  onCancel: () => void
  onComplete: () => void
  pending: boolean
}) {
  const name = appt.guestName ?? appt.customer?.name ?? "Unknown"

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-0.5">
            <p className="text-sm font-medium text-white">{name}</p>
            <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${STATUS_COLORS[appt.status] ?? ""}`}>
              {appt.status}
            </span>
          </div>
          <p className="text-xs text-zinc-400">
            {formatApptTime(appt.appointmentTime)} · {appt.serviceType}
          </p>
          {appt.guestPhone && <p className="text-xs text-zinc-500 mt-0.5">{appt.guestPhone}</p>}
          {appt.notes && <p className="text-xs text-zinc-500 mt-1 italic">{appt.notes}</p>}
        </div>

        <div className="flex flex-col gap-1.5 flex-shrink-0">
          {appt.status === "PENDING" && (
            <button
              onClick={onConfirm}
              disabled={pending}
              className="px-3 py-1 bg-emerald-700 hover:bg-emerald-600 text-white text-xs rounded-lg transition-colors"
            >
              Confirm
            </button>
          )}
          {appt.status === "CONFIRMED" && (
            <button
              onClick={onComplete}
              disabled={pending}
              className="px-3 py-1 bg-violet-700 hover:bg-violet-600 text-white text-xs rounded-lg transition-colors"
            >
              Complete
            </button>
          )}
          {appt.status !== "CANCELLED" && appt.status !== "COMPLETED" && (
            <button
              onClick={onCancel}
              disabled={pending}
              className="px-3 py-1 bg-zinc-800 hover:bg-red-900/40 hover:text-red-300 text-zinc-400 text-xs rounded-lg transition-colors"
            >
              Cancel
            </button>
          )}
          {appt.customer && (
            <Link
              href={`/customers/${appt.customer.id}`}
              className="px-3 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-400 text-xs rounded-lg text-center transition-colors"
            >
              Customer
            </Link>
          )}
        </div>
      </div>
    </div>
  )
}
