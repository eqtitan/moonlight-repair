// Pure rules for shop-board sticky notes, kept free of Prisma for unit tests.
// Due dates are shop-local "YYYY-MM-DD" strings (see service-reminders.ts).
import { isDateString } from "@/lib/service-reminders"

export const NOTE_KINDS = ["CALLBACK", "ORDER", "PICKUP", "OTHER"] as const
export type NoteKind = (typeof NOTE_KINDS)[number]

export const NOTE_KIND_LABELS: Record<NoteKind, string> = {
  CALLBACK: "Call back",
  ORDER: "Order",
  PICKUP: "Pickup",
  OTHER: "To-do",
}

export const MAX_NOTE_LENGTH = 500

export function isNoteKind(v: string): v is NoteKind {
  return (NOTE_KINDS as readonly string[]).includes(v)
}

export function cleanNoteBody(raw: string): string | null {
  const b = raw.replace(/\r\n/g, "\n").trim().slice(0, MAX_NOTE_LENGTH)
  return b || null
}

/** An optional due date: blank means none; anything else must be a real date. */
export function parseNoteDue(raw: string): { ok: true; date: string | null } | { ok: false; error: string } {
  const v = raw.trim()
  if (!v) return { ok: true, date: null }
  return isDateString(v) ? { ok: true, date: v } : { ok: false, error: "Pick a real date" }
}

export type Urgency = "overdue" | "today" | "upcoming" | "none"

export function noteUrgency(dueDate: string | null, today: string): Urgency {
  if (!dueDate) return "none"
  if (dueDate < today) return "overdue"
  if (dueDate === today) return "today"
  return "upcoming"
}

const RANK: Record<Urgency, number> = { overdue: 0, today: 1, upcoming: 2, none: 3 }

/** Overdue first, then due today, then by due date, then undated; newest first within a tie. */
export function sortNotes<T extends { dueDate: string | null; createdAt: Date }>(notes: T[], today: string): T[] {
  return [...notes].sort((a, b) => {
    const r = RANK[noteUrgency(a.dueDate, today)] - RANK[noteUrgency(b.dueDate, today)]
    if (r) return r
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1
    return b.createdAt.getTime() - a.createdAt.getTime()
  })
}
