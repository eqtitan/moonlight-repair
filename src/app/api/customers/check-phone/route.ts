import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { apiAuth } from "@/lib/api-auth"
import { phoneKey, samePhone } from "@/lib/phone"

export async function GET(req: NextRequest) {
  const auth = await apiAuth()
  if (auth instanceof NextResponse) return auth
  const phone = req.nextUrl.searchParams.get("phone")?.trim()
  if (!phone || phoneKey(phone).length < 7) return NextResponse.json({ match: null })

  // Numbers are stored as typed, so "(555) 123-4567" doesn't contain the digits
  // in a row. Narrow by a part no format splits, then compare digits only.
  const candidates = await prisma.customer.findMany({
    where: { phone: { contains: phoneKey(phone).slice(-2) } },
    select: { id: true, name: true, phone: true },
    orderBy: { createdAt: "asc" },
  })
  const customer = candidates.find((c) => samePhone(c.phone, phone))

  return NextResponse.json({ match: customer ?? null })
}
