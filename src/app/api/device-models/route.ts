import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { seedModelsForBrand } from "@/lib/catalog-data"
import { apiAuth } from "@/lib/api-auth"

// Returns model suggestions for a brand: distinct models the shop has already
// entered for that brand (learns from history) merged with a small seed list.
export async function GET(req: NextRequest) {
  const auth = await apiAuth()
  if (auth instanceof NextResponse) return auth
  const brand = req.nextUrl.searchParams.get("brand")?.trim()
  if (!brand) return NextResponse.json({ models: [] })

  const rows = await prisma.device.findMany({
    where: { brand: { equals: brand }, model: { not: null } },
    select: { model: true },
    distinct: ["model"],
    take: 200,
  })

  const fromHistory = rows.map((r) => r.model!).filter(Boolean)
  const merged = Array.from(new Set([...fromHistory, ...seedModelsForBrand(brand)]))
  merged.sort((a, b) => a.localeCompare(b))
  return NextResponse.json({ models: merged })
}
