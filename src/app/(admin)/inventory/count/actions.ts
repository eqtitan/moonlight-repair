"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { requireUser } from "@/lib/auth"
import { hasRole } from "@/lib/roles"
import { logAudit } from "@/lib/audit"
import { planCountFinish } from "@/lib/stock-count"

function refresh(countId?: string) {
  revalidatePath("/inventory")
  revalidatePath("/inventory/count")
  if (countId) revalidatePath(`/inventory/count/${countId}`)
  revalidatePath("/")
}

/** Start a count, or open the one already in progress (only one at a time). */
export async function startCountAction() {
  const user = await requireUser()
  const open = await prisma.stockCount.findFirst({ where: { status: "OPEN" } })
  if (open) redirect(`/inventory/count/${open.id}`)
  const count = await prisma.stockCount.create({ data: { startedBy: user.name } })
  await logAudit("stock_count.started", "stock_count", count.id)
  refresh(count.id)
  redirect(`/inventory/count/${count.id}`)
}

/**
 * Save one part's count (null clears it). The part's current stock is stored
 * as "expected" at that moment; finishing applies counted − expected.
 */
export async function saveCountLineAction(countId: string, partId: string, counted: number | null) {
  const user = await requireUser()
  if (counted !== null && (!Number.isInteger(counted) || counted < 0 || counted > 100000)) {
    return { error: "Enter a whole number, 0 or more" }
  }
  const count = await prisma.stockCount.findUnique({ where: { id: countId }, select: { status: true } })
  if (!count || count.status !== "OPEN") return { error: "This count is no longer open; reload the page" }
  const part = await prisma.part.findUnique({ where: { id: partId }, select: { quantityOnHand: true, kind: true } })
  if (!part || part.kind !== "PART") return { error: "Part not found" }

  if (counted === null) {
    await prisma.stockCountLine.deleteMany({ where: { countId, partId } })
    return { success: true, expected: part.quantityOnHand, counted: null }
  }
  const data = { expectedQty: part.quantityOnHand, countedQty: counted, countedBy: user.name, countedAt: new Date() }
  await prisma.stockCountLine.upsert({
    where: { countId_partId: { countId, partId } },
    create: { countId, partId, ...data },
    update: data,
  })
  return { success: true, expected: part.quantityOnHand, counted }
}

/** Apply the count's differences in one go (manager or owner). */
export async function finishCountAction(countId: string) {
  const user = await requireUser()
  if (!hasRole(user.role, "MANAGER")) return { error: "Only a manager or the owner can finish a count" }

  const result = await prisma.$transaction(async (tx) => {
    const count = await tx.stockCount.findUnique({ where: { id: countId }, include: { lines: true } })
    if (!count || count.status !== "OPEN") return { error: "This count is no longer open; reload the page" }
    const parts = await tx.part.findMany({
      where: { id: { in: count.lines.map((l) => l.partId) } },
      select: { id: true, quantityOnHand: true },
    })
    const plan = planCountFinish(count.lines, new Map(parts.map((p) => [p.id, p.quantityOnHand])))
    for (const c of plan) {
      await tx.part.update({ where: { id: c.partId }, data: { quantityOnHand: c.after } })
      await tx.stockAdjustment.create({
        data: {
          partId: c.partId, delta: c.delta, before: c.before, after: c.after,
          reason: c.floored ? "Stock count (would have gone below 0; set to 0)" : "Stock count",
          source: "COUNT", countId, createdBy: user.name,
        },
      })
    }
    await tx.stockCount.update({ where: { id: countId }, data: { status: "FINISHED", finishedBy: user.name, finishedAt: new Date() } })
    return { changed: plan.length, counted: count.lines.length }
  })
  if ("error" in result) return result
  await logAudit("stock_count.finished", "stock_count", countId, `${result.counted} counted, ${result.changed} changed`)
  refresh(countId)
  return { success: true, ...result }
}

/** Throw a count away; stock is untouched (manager or owner). */
export async function cancelCountAction(countId: string) {
  const user = await requireUser()
  if (!hasRole(user.role, "MANAGER")) return { error: "Only a manager or the owner can cancel a count" }
  const done = await prisma.stockCount.updateMany({
    where: { id: countId, status: "OPEN" },
    data: { status: "CANCELLED", finishedBy: user.name, finishedAt: new Date() },
  })
  if (done.count === 0) return { error: "This count is no longer open; reload the page" }
  await logAudit("stock_count.cancelled", "stock_count", countId)
  refresh(countId)
  return { success: true }
}
