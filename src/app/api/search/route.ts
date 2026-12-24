import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { apiAuth } from "@/lib/api-auth"

export async function GET(req: NextRequest) {
  const auth = await apiAuth()
  if (auth instanceof NextResponse) return auth
  const q = req.nextUrl.searchParams.get("q")?.trim() ?? ""
  if (q.length < 2) return NextResponse.json({ customers: [], tickets: [], parts: [] })

  const [customers, tickets, parts] = await Promise.all([
    prisma.customer.findMany({
      where: {
        OR: [
          { name: { contains: q } },
          { phone: { contains: q } },
          { email: { contains: q } },
        ],
      },
      take: 5,
      select: { id: true, name: true, phone: true, email: true },
    }),
    prisma.ticket.findMany({
      where: {
        OR: [
          { ticketCode: { contains: q.toUpperCase() } },
          { title: { contains: q } },
          { customer: { name: { contains: q } } },
        ],
      },
      take: 5,
      select: {
        id: true,
        ticketCode: true,
        title: true,
        status: true,
        customer: { select: { name: true } },
      },
    }),
    prisma.part.findMany({
      where: {
        kind: { not: "CUSTOM" },
        OR: [
          { name: { contains: q } },
          { sku: { contains: q } },
        ],
      },
      take: 3,
      select: { id: true, name: true, sku: true, quantityOnHand: true },
    }),
  ])

  return NextResponse.json({ customers, tickets, parts })
}
