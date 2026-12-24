"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { requireUser } from "@/lib/auth"
import { logAudit } from "@/lib/audit"
import { cleanNoteBody, isNoteKind, parseNoteDue } from "@/lib/sticky-notes"

type NoteInput = { body: string; kind: string; dueDate: string; assignedToId: string; ticketCode?: string }

function refresh(ticketId?: string | null) {
  revalidatePath("/")
  if (ticketId) revalidatePath(`/tickets/${ticketId}`)
}

/**
 * Add a sticky note. `ticketId` comes from the ticket page (bound server-side);
 * on the dashboard a ticket can be linked by typing its code instead. A linked
 * ticket also links its customer.
 */
export async function addStickyNoteAction(ticketId: string | null, input: NoteInput) {
  const user = await requireUser()
  const body = cleanNoteBody(input.body)
  if (!body) return { error: "Write the note" }
  if (!isNoteKind(input.kind)) return { error: "Pick a type" }
  const due = parseNoteDue(input.dueDate)
  if (!due.ok) return { error: due.error }

  let ticket: { id: string; customerId: string } | null = null
  if (ticketId) {
    ticket = await prisma.ticket.findUnique({ where: { id: ticketId }, select: { id: true, customerId: true } })
    if (!ticket) return { error: "Ticket not found" }
  } else if (input.ticketCode?.trim()) {
    const code = input.ticketCode.trim().toUpperCase()
    ticket = await prisma.ticket.findUnique({ where: { ticketCode: code }, select: { id: true, customerId: true } })
    if (!ticket) return { error: `No ticket ${code}` }
  }

  let assignedToId: string | null = null
  if (input.assignedToId) {
    const tech = await prisma.technician.findFirst({ where: { id: input.assignedToId, active: true }, select: { id: true } })
    if (!tech) return { error: "That person isn't on the team" }
    assignedToId = tech.id
  }

  const note = await prisma.stickyNote.create({
    data: {
      body, kind: input.kind, dueDate: due.date, assignedToId,
      ticketId: ticket?.id ?? null, customerId: ticket?.customerId ?? null, createdBy: user.name,
    },
  })
  await logAudit("note.created", ticket ? "ticket" : "note", ticket?.id ?? note.id, `${input.kind}${due.date ? ` due ${due.date}` : ""}`)
  refresh(ticket?.id)
  return { success: true }
}

/** Tick a note off (or untick it if `done` is false). Done notes leave the board but are kept. */
export async function setStickyNoteDoneAction(id: string, done: boolean) {
  const user = await requireUser()
  const note = await prisma.stickyNote.findUnique({ where: { id } })
  if (!note) return { error: "Note not found" }
  await prisma.stickyNote.update({
    where: { id },
    data: done ? { doneAt: new Date(), doneBy: user.name } : { doneAt: null, doneBy: null },
  })
  await logAudit(done ? "note.done" : "note.reopened", note.ticketId ? "ticket" : "note", note.ticketId ?? id, note.body.slice(0, 60))
  refresh(note.ticketId)
  return { success: true }
}

/** Move a ticket to a bench / shelf, or clear it with an empty id. */
export async function setTicketBenchAction(ticketId: string, benchId: string) {
  await requireUser()
  const bench = benchId ? await prisma.bench.findUnique({ where: { id: benchId }, select: { id: true, name: true } }) : null
  if (benchId && !bench) return { error: "Bench not found" }
  await prisma.ticket.update({ where: { id: ticketId }, data: { benchId: bench?.id ?? null } })
  await logAudit("ticket.bench", "ticket", ticketId, bench?.name ?? "none")
  revalidatePath(`/tickets/${ticketId}`)
  revalidatePath("/tickets")
  return { success: true }
}
