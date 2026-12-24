"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { computeInvoiceTotals } from "@/lib/money"
import { getSettings } from "@/lib/settings"
import { logAudit } from "@/lib/audit"
import { sendEmailComm, sendSmsComm } from "@/lib/notify"
import { buildSaleReceiptEmail, buildSaleReceiptSms } from "@/lib/sale-receipt"
import { requireUser, requireRole } from "@/lib/auth"

export type PosCartLine = { partId: string; quantity: number }

export async function createRetailSaleAction(formData: FormData) {
  await requireUser()
  const customerId = (formData.get("customerId") as string) || null
  const guestName = (formData.get("guestName") as string)?.trim() || null
  const paymentMethod = (formData.get("paymentMethod") as string) || "CASH"
  const notes = (formData.get("notes") as string)?.trim() || null

  const itemCount = parseInt(formData.get("itemCount") as string) || 0
  if (itemCount === 0) return { error: "Add at least one item" }

  const lines: PosCartLine[] = []
  for (let i = 0; i < itemCount; i++) {
    const partId = formData.get(`item_${i}_partId`) as string
    const quantity = parseFloat(formData.get(`item_${i}_quantity`) as string) || 0
    if (partId && quantity > 0) lines.push({ partId, quantity })
  }
  if (lines.length === 0) return { error: "Add at least one item" }

  // Merge duplicate part lines (defensive — UI shouldn't produce these, but
  // a stale double-click could).
  const merged = new Map<string, number>()
  for (const l of lines) merged.set(l.partId, (merged.get(l.partId) ?? 0) + l.quantity)

  const parts = await prisma.part.findMany({ where: { id: { in: [...merged.keys()] } } })
  const partsById = new Map(parts.map((p) => [p.id, p]))

  // Validate stock for physical parts before committing anything.
  for (const [partId, qty] of merged) {
    const part = partsById.get(partId)
    if (!part) return { error: "One of the selected items no longer exists" }
    if (part.kind !== "SERVICE" && part.quantityOnHand < qty) {
      return { error: `Insufficient stock for ${part.name} (have ${part.quantityOnHand}, need ${qty})` }
    }
  }

  const { tax_rate_default } = await getSettings(["tax_rate_default"])
  const taxRate = parseFloat(tax_rate_default ?? "0") || 0

  const saleLines = [...merged.entries()].map(([partId, quantity]) => {
    const part = partsById.get(partId)!
    return { partId, quantity, unitPrice: part.sellPrice, taxable: part.taxable, name: part.name }
  })

  const { subtotal, taxAmount, total } = computeInvoiceTotals(
    saleLines.map((l) => ({ qty: l.quantity, unitPrice: l.unitPrice, taxable: l.taxable })),
    0,
    taxRate
  )

  const sale = await prisma.$transaction(async (tx) => {
    const created = await tx.retailSale.create({
      data: {
        customerId: customerId || null,
        guestName: customerId ? null : guestName,
        subtotal,
        taxRate,
        taxAmount,
        total,
        paymentMethod,
        notes,
        items: {
          create: saleLines.map((l) => ({ partId: l.partId, quantity: l.quantity, unitPrice: l.unitPrice })),
        },
      },
    })

    // Decrement inventory for physical parts (reuses the same clamp-at-zero
    // approach as adjustStockAction in inventory/actions.ts).
    for (const l of saleLines) {
      const part = partsById.get(l.partId)!
      if (part.kind !== "SERVICE") {
        await tx.part.update({
          where: { id: l.partId },
          data: { quantityOnHand: Math.max(0, part.quantityOnHand - l.quantity) },
        })
      }
    }

    return created
  })

  await logAudit("retail_sale.create", "retail_sale", sale.id, `${saleLines.length} item(s), ${paymentMethod}, total $${total.toFixed(2)}`)

  revalidatePath("/pos")
  revalidatePath("/sales")
  revalidatePath("/inventory")
  redirect(`/sales/${sale.id}`)
}

export async function voidRetailSaleAction(saleId: string) {
  await requireRole("MANAGER")
  const sale = await prisma.retailSale.findUnique({ where: { id: saleId }, include: { items: { include: { part: true } } } })
  if (!sale) return { error: "Sale not found" }
  if (sale.status === "VOID") return { error: "Already voided" }

  await prisma.$transaction(async (tx) => {
    // Restock physical parts sold in this sale.
    for (const item of sale.items) {
      if (item.part.kind !== "SERVICE") {
        await tx.part.update({ where: { id: item.partId }, data: { quantityOnHand: { increment: item.quantity } } })
      }
    }
    await tx.retailSale.update({ where: { id: saleId }, data: { status: "VOID" } })
  })

  await logAudit("retail_sale.void", "retail_sale", saleId, "Sale voided, stock restored")
  revalidatePath(`/sales/${saleId}`)
  revalidatePath("/sales")
  revalidatePath("/inventory")
  return { success: true }
}

export async function sendSaleReceiptAction(saleId: string, channel: "email" | "sms") {
  await requireUser()
  const sale = await prisma.retailSale.findUnique({
    where: { id: saleId },
    include: { customer: true, items: { include: { part: true } } },
  })
  if (!sale) return { error: "Sale not found" }

  const { business_name } = await getSettings(["business_name"])
  const businessName = business_name ?? "Moonlight"
  const receiptSale = {
    id: sale.id,
    subtotal: sale.subtotal,
    taxRate: sale.taxRate,
    taxAmount: sale.taxAmount,
    total: sale.total,
    paymentMethod: sale.paymentMethod,
    items: sale.items.map((item) => ({ name: item.part.name, quantity: item.quantity, unitPrice: item.unitPrice })),
  }

  let ok = false
  if (channel === "email") {
    if (!sale.customer?.email) return { error: "This customer has no email on file" }
    const { subject, body } = buildSaleReceiptEmail(businessName, receiptSale, sale.customer.firstName || sale.customer.name)
    ok = await sendEmailComm(sale.customer.email, subject, body, { customerId: sale.customerId })
  } else {
    if (!sale.customer?.smsOptIn || !sale.customer.phone) {
      return { error: "This customer hasn't opted in to SMS, or has no phone on file" }
    }
    const sms = buildSaleReceiptSms(businessName, receiptSale)
    ok = await sendSmsComm(sale.customer.phone, sms, { customerId: sale.customerId })
  }

  if (!ok) return { error: `Failed to send ${channel === "email" ? "email" : "text"} — check notification settings` }

  await logAudit("retail_sale.receipt_sent", "retail_sale", saleId, `Receipt sent via ${channel}`)
  return { success: true }
}
