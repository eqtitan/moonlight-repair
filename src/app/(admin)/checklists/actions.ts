"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { parseChecklistItemLines } from "@/lib/checklist"
import { requireUser, requireRole } from "@/lib/auth"

export async function createChecklistTemplateAction(formData: FormData) {
  await requireRole("MANAGER")
  const name = (formData.get("name") as string)?.trim()
  if (!name) return { error: "Name is required" }

  const itemsText = (formData.get("items") as string) ?? ""
  const items = parseChecklistItemLines(itemsText)
  if (items.length === 0) return { error: "Add at least one checklist item" }

  const template = await prisma.checklistTemplate.create({
    data: {
      name,
      deviceTypeHint: (formData.get("deviceTypeHint") as string)?.trim() || null,
      items: { create: items.map((i) => ({ label: i.label, sortOrder: i.sortOrder })) },
    },
  })

  revalidatePath("/checklists")
  redirect(`/checklists/${template.id}`)
}

export async function updateChecklistTemplateAction(id: string, formData: FormData) {
  await requireRole("MANAGER")
  const name = (formData.get("name") as string)?.trim()
  if (!name) return { error: "Name is required" }

  const itemsText = (formData.get("items") as string) ?? ""
  const items = parseChecklistItemLines(itemsText)
  if (items.length === 0) return { error: "Add at least one checklist item" }

  // Replace the item set wholesale — simplest correct approach, and template
  // items are only ever copied onto tickets at intake time (never referenced
  // live), so rewriting them here can't retroactively change any ticket.
  await prisma.$transaction([
    prisma.checklistTemplateItem.deleteMany({ where: { templateId: id } }),
    prisma.checklistTemplate.update({
      where: { id },
      data: {
        name,
        deviceTypeHint: (formData.get("deviceTypeHint") as string)?.trim() || null,
        active: formData.get("active") === "on",
        items: { create: items.map((i) => ({ label: i.label, sortOrder: i.sortOrder })) },
      },
    }),
  ])

  revalidatePath("/checklists")
  revalidatePath(`/checklists/${id}`)
  return { success: true }
}

export async function deleteChecklistTemplateAction(id: string) {
  await requireRole("MANAGER")
  await prisma.checklistTemplate.delete({ where: { id } })
  revalidatePath("/checklists")
  redirect("/checklists")
}

// ── Ticket-side checklist actions ──────────────────────────────────────────

export async function attachChecklistToTicketAction(ticketId: string, templateId: string) {
  await requireUser()
  const template = await prisma.checklistTemplate.findUnique({
    where: { id: templateId },
    include: { items: { orderBy: { sortOrder: "asc" } } },
  })
  if (!template) return { error: "Checklist template not found" }

  const created = await prisma.$transaction(
    template.items.map((item, i) =>
      prisma.ticketChecklistItem.create({
        data: { ticketId, label: item.label, sortOrder: i, checked: false },
      })
    )
  )

  revalidatePath(`/tickets/${ticketId}`)
  return {
    success: true,
    items: created.map((c) => ({ id: c.id, label: c.label, checked: c.checked, note: c.note, sortOrder: c.sortOrder })),
  }
}

export async function toggleTicketChecklistItemAction(itemId: string, checked: boolean) {
  await requireUser()
  const item = await prisma.ticketChecklistItem.update({ where: { id: itemId }, data: { checked } })
  revalidatePath(`/tickets/${item.ticketId}`)
  return { success: true }
}

export async function updateTicketChecklistItemNoteAction(itemId: string, note: string) {
  await requireUser()
  const item = await prisma.ticketChecklistItem.update({ where: { id: itemId }, data: { note: note || null } })
  revalidatePath(`/tickets/${item.ticketId}`)
  return { success: true }
}
