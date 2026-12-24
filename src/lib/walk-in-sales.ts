// Walk-in (retail) sales in the money reports. A sale is paid in full when it
// is rung up, so its total is money in on that day. A voided sale is left out
// of every report, including the day it was made.
import { prisma } from "@/lib/prisma"

/** The number printed on the sale's receipt. */
export function saleNumber(id: string): string {
  return `Sale #${id.slice(-8).toUpperCase()}`
}

export function saleCustomer(s: { customer: { name: string } | null; guestName: string | null }): string {
  return s.customer?.name ?? s.guestName ?? "Walk-in"
}

/** Completed sales made in the period, oldest first. Leave an end out for no limit. */
export function completedSales(period: { gte?: Date; lte?: Date }) {
  return prisma.retailSale.findMany({
    where: { status: "COMPLETED", createdAt: period },
    orderBy: { createdAt: "asc" },
    include: { customer: { select: { name: true } } },
  })
}

/** Walk-in revenue since a moment, tax included (like invoice totals). */
export async function salesTotalSince(from: Date): Promise<number> {
  const r = await prisma.retailSale.aggregate({
    where: { status: "COMPLETED", createdAt: { gte: from } },
    _sum: { total: true },
  })
  return r._sum.total ?? 0
}
