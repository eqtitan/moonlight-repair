"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { requireUser, requireRole } from "@/lib/auth"
import { stockCommittedAt, tracksStock } from "@/lib/stock"

// Build the catalog-item data common to create + update, branching on kind.
function catalogDataFromForm(formData: FormData) {
  const kind = (formData.get("kind") as string) === "SERVICE" ? "SERVICE" : "PART"
  const common = {
    kind,
    name: (formData.get("name") as string).trim(),
    sku: (formData.get("sku") as string)?.trim() || null,
    description: (formData.get("description") as string)?.trim() || null,
    sellPrice: parseFloat(formData.get("sellPrice") as string) || 0,
    // Unchecked checkboxes are absent from FormData; checked send "on".
    taxable: formData.get("taxable") === "on",
    active: formData.get("active") === "on",
  }

  if (kind === "SERVICE") {
    const rateType = (formData.get("rateType") as string) === "HOURLY" ? "HOURLY" : "FLAT"
    // Services carry no inventory.
    return { ...common, rateType, quantityOnHand: 0, costPrice: 0, lowStockThreshold: 0, onOrderQty: 0, reorderUrl: null }
  }

  return {
    ...common,
    rateType: null,
    quantityOnHand: Math.max(0, parseInt(formData.get("quantityOnHand") as string) || 0),
    costPrice: parseFloat(formData.get("costPrice") as string) || 0,
    lowStockThreshold: parseInt(formData.get("lowStockThreshold") as string) || 2,
    onOrderQty: Math.max(0, parseInt(formData.get("onOrderQty") as string) || 0),
    reorderUrl: (formData.get("reorderUrl") as string)?.trim() || null,
  }
}

export async function createPartAction(formData: FormData) {
  await requireRole("MANAGER")
  const name = (formData.get("name") as string)?.trim()
  if (!name) return { error: "Name is required" }

  const part = await prisma.part.create({ data: catalogDataFromForm(formData) })

  revalidatePath("/inventory")
  redirect(`/inventory/${part.id}`)
}

export async function updatePartAction(id: string, formData: FormData) {
  const user = await requireRole("MANAGER")
  const name = (formData.get("name") as string)?.trim()
  if (!name) return { error: "Name is required" }

  const data = catalogDataFromForm(formData)
  await prisma.$transaction(async (tx) => {
    const before = await tx.part.findUnique({ where: { id }, select: { quantityOnHand: true, kind: true } })
    await tx.part.update({ where: { id }, data })
    // Typing a new number on the form is a stock change too: keep it in the history.
    if (before && before.kind === "PART" && data.kind === "PART" && before.quantityOnHand !== data.quantityOnHand) {
      await tx.stockAdjustment.create({
        data: {
          partId: id, delta: data.quantityOnHand - before.quantityOnHand, before: before.quantityOnHand,
          after: data.quantityOnHand, reason: "Edited on the part form", source: "MANUAL", createdBy: user.name,
        },
      })
    }
  })

  revalidatePath("/inventory")
  revalidatePath(`/inventory/${id}`)
  return { success: true }
}

export async function adjustStockAction(id: string, delta: number, reason?: string) {
  const user = await requireUser()
  if (!Number.isInteger(delta) || delta === 0) return { error: "Enter a whole number to add or remove" }
  const newQty = await prisma.$transaction(async (tx) => {
    const part = await tx.part.findUnique({ where: { id } })
    if (!part) return null
    const after = Math.max(0, part.quantityOnHand + delta)
    await tx.part.update({ where: { id }, data: { quantityOnHand: after } })
    if (after !== part.quantityOnHand) {
      await tx.stockAdjustment.create({
        data: {
          partId: id, delta: after - part.quantityOnHand, before: part.quantityOnHand, after,
          reason: reason?.trim().slice(0, 200) || null, source: "MANUAL", createdBy: user.name,
        },
      })
    }
    return after
  })
  if (newQty === null) return { error: "Part not found" }

  revalidatePath("/inventory")
  revalidatePath(`/inventory/${id}`)
  revalidatePath("/")
  return { success: true, newQuantity: newQty }
}

export async function addPartToTicketAction(
  ticketId: string,
  partId: string,
  quantity: number
) {
  await requireUser()
  if (!(quantity > 0)) return { error: "Quantity must be more than 0" }
  const [part, ticket] = await Promise.all([
    prisma.part.findUnique({ where: { id: partId } }),
    prisma.ticket.findUnique({ where: { id: ticketId }, select: { status: true } }),
  ])
  if (!part || part.kind === "CUSTOM") return { error: "Item not found" }
  if (!ticket) return { error: "Ticket not found" }

  // Before the repair starts a line is only a quote, so it takes no stock and
  // a part that still has to be ordered can be quoted (see lib/stock.ts).
  // Once the repair has started, stock is taken as the line is added.
  const commitNow = stockCommittedAt(ticket.status)
  const takesStock = commitNow && tracksStock(part.kind)

  // Merge with an existing line only if its stock state matches, so a line's
  // flag always describes all of its quantity.
  const existing = await prisma.ticketPart.findFirst({
    where: { ticketId, partId, stockCommitted: commitNow },
  })

  const ticketPart = await prisma.$transaction(async (tx) => {
    const tp = existing
      ? await tx.ticketPart.update({ where: { id: existing.id }, data: { quantity: existing.quantity + quantity } })
      : await tx.ticketPart.create({
          data: { ticketId, partId, quantity, unitPriceAtSale: part.sellPrice, stockCommitted: commitNow },
        })
    if (takesStock) {
      await tx.part.update({ where: { id: partId }, data: { quantityOnHand: { decrement: quantity } } })
    }
    return tp
  })

  revalidatePath(`/tickets/${ticketId}`)
  revalidatePath("/inventory")
  return {
    success: true,
    ticketPart: {
      id: ticketPart.id,
      partId,
      quantity: ticketPart.quantity,
      unitPriceAtSale: ticketPart.unitPriceAtSale,
      name: part.name,
      taxable: part.taxable,
    },
  }
}

// A one-off charge that isn't in the catalog (an odd part, a rush fee). It's
// stored as a hidden, single-use catalog row (kind CUSTOM, inactive) so the
// quote, invoice and receipt handle it like any other line; it never shows in
// Inventory, the POS or Low Stock, and is deleted with its ticket line.
export async function addCustomLineToTicketAction(
  ticketId: string,
  description: string,
  unitPrice: number,
  quantity: number,
  taxable: boolean
) {
  await requireUser()
  const name = description.trim()
  if (!name) return { error: "Describe the item" }
  if (!(unitPrice >= 0)) return { error: "Enter a price" }
  if (!(quantity > 0)) return { error: "Quantity must be more than 0" }
  const ticket = await prisma.ticket.findUnique({ where: { id: ticketId }, select: { id: true } })
  if (!ticket) return { error: "Ticket not found" }

  const ticketPart = await prisma.$transaction(async (tx) => {
    const part = await tx.part.create({
      data: { kind: "CUSTOM", name, sellPrice: unitPrice, taxable, active: false, lowStockThreshold: 0 },
    })
    return tx.ticketPart.create({
      data: { ticketId, partId: part.id, quantity, unitPriceAtSale: unitPrice, stockCommitted: true },
    })
  })

  revalidatePath(`/tickets/${ticketId}`)
  return {
    success: true,
    ticketPart: {
      id: ticketPart.id,
      partId: ticketPart.partId,
      quantity: ticketPart.quantity,
      unitPriceAtSale: ticketPart.unitPriceAtSale,
      name,
      taxable,
    },
  }
}

export async function removePartFromTicketAction(ticketPartId: string) {
  await requireUser()
  // Trust the stored line, not the browser, for what to return to stock.
  const tp = await prisma.ticketPart.findUnique({
    where: { id: ticketPartId },
    include: { part: { select: { kind: true } } },
  })
  if (!tp) return
  await prisma.$transaction(async (tx) => {
    await tx.ticketPart.delete({ where: { id: ticketPartId } })
    if (tp.stockCommitted && tracksStock(tp.part.kind)) {
      await tx.part.update({ where: { id: tp.partId }, data: { quantityOnHand: { increment: tp.quantity } } })
    }
    if (tp.part.kind === "CUSTOM") await tx.part.delete({ where: { id: tp.partId } })
  })
  revalidatePath(`/tickets/${tp.ticketId}`)
  revalidatePath("/inventory")
}
