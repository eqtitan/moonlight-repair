"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { requireRole, requireUser } from "@/lib/auth"
import { logAudit } from "@/lib/audit"
import { setSetting } from "@/lib/settings"
import { checkDueDate, cleanMessage, localToday } from "@/lib/service-reminders"
import { REMINDERS_ENABLED_KEY, sendServiceReminder } from "@/lib/reminder-send"

function refresh(ticketId?: string | null) {
  revalidatePath("/reminders")
  if (ticketId) revalidatePath(`/tickets/${ticketId}`)
}

/** Add a reminder from a ticket. The message arrives already filled in (staff can edit it). */
export async function addServiceReminderAction(ticketId: string, templateId: string, dueDate: string, message: string) {
  const user = await requireUser()
  const due = checkDueDate(dueDate, localToday())
  if (!due.ok) return { error: due.error }
  const text = cleanMessage(message)
  if (!text) return { error: "Write the reminder message" }

  const ticket = await prisma.ticket.findUnique({ where: { id: ticketId }, select: { id: true, customerId: true, deviceId: true } })
  if (!ticket) return { error: "Ticket not found" }
  const template = templateId
    ? await prisma.reminderTemplate.findUnique({ where: { id: templateId }, select: { id: true } })
    : null

  const r = await prisma.serviceReminder.create({
    data: {
      customerId: ticket.customerId, ticketId: ticket.id, deviceId: ticket.deviceId,
      templateId: template?.id ?? null, dueDate: due.date, message: text, createdBy: user.name,
    },
  })
  await logAudit("reminder.created", "ticket", ticketId, `due ${due.date}`)
  refresh(ticketId)
  return { success: true, reminderId: r.id }
}

export async function cancelServiceReminderAction(id: string) {
  await requireUser()
  const r = await prisma.serviceReminder.findUnique({ where: { id } })
  if (!r) return { error: "Reminder not found" }
  if (r.sentAt) return { error: "Already sent" }
  if (r.cancelledAt) return { success: true }
  await prisma.serviceReminder.update({ where: { id }, data: { cancelledAt: new Date() } })
  await logAudit("reminder.cancelled", "ticket", r.ticketId ?? r.customerId, `due ${r.dueDate}`)
  refresh(r.ticketId)
  return { success: true }
}

/** Send one reminder right away, whatever its due date (managers only). */
export async function sendServiceReminderNowAction(id: string) {
  await requireRole("MANAGER")
  const out = await sendServiceReminder(id)
  const r = await prisma.serviceReminder.findUnique({ where: { id }, select: { ticketId: true, customerId: true } })
  if (out.sent) await logAudit("reminder.sent", "ticket", r?.ticketId ?? r?.customerId ?? id, `by hand via ${out.via}`)
  refresh(r?.ticketId)
  return out.sent ? { success: true, via: out.via } : { error: out.error }
}

export async function setRemindersEnabledAction(on: boolean) {
  await requireRole("MANAGER")
  await setSetting(REMINDERS_ENABLED_KEY, on ? "true" : "false")
  await logAudit("reminder.sending", "setting", REMINDERS_ENABLED_KEY, on ? "on" : "off")
  refresh()
  return { success: true }
}

/** Create or update a reminder template. Templates are retired (inactive), never deleted. */
export async function saveReminderTemplateAction(formData: FormData) {
  await requireRole("MANAGER")
  const id = String(formData.get("id") ?? "").trim()
  const name = String(formData.get("name") ?? "").trim().slice(0, 60)
  const message = cleanMessage(String(formData.get("message") ?? ""))
  const months = Math.round(Number(formData.get("defaultMonths")))
  const active = formData.get("active") === "on"
  if (!name) return { error: "Give the template a name" }
  if (!message) return { error: "Write the template message" }
  if (!Number.isFinite(months) || months < 1 || months > 60) return { error: "Months must be 1 to 60" }

  const clash = await prisma.reminderTemplate.findFirst({ where: { name, NOT: id ? { id } : undefined } })
  if (clash) return { error: `There is already a template called ${name}` }

  if (id) {
    await prisma.reminderTemplate.update({ where: { id }, data: { name, message, defaultMonths: months, active } })
  } else {
    const last = await prisma.reminderTemplate.aggregate({ _max: { sortOrder: true } })
    await prisma.reminderTemplate.create({ data: { name, message, defaultMonths: months, sortOrder: (last._max.sortOrder ?? 0) + 10 } })
  }
  refresh()
  return { success: true }
}
