import { prisma } from "@/lib/prisma"
import { getSetting } from "@/lib/settings"
import { AnalyticsClient } from "./analytics-client"
import { requireUser } from "@/lib/auth"
import { completedSales } from "@/lib/walk-in-sales"

export default async function AnalyticsPage() {
  await requireUser()
  // Revenue data — last 12 months by month: paid invoices and walk-in sales
  const paidInvoices = await prisma.invoice.findMany({
    where: { status: "PAID", paidAt: { not: null } },
    select: { total: true, paidAt: true },
  })
  const sales = await completedSales({})
  const income = [
    ...paidInvoices.map((inv) => ({ at: inv.paidAt!, total: inv.total })),
    ...sales.map((s) => ({ at: s.createdAt, total: s.total })),
  ]

  // Ticket counts by type (title)
  const tickets = await prisma.ticket.findMany({
    select: { title: true, status: true, createdAt: true, closedAt: true },
  })

  // Customers with geocoding
  const customers = await prisma.customer.findMany({
    where: {
      geocodedLat: { not: null },
      geocodedLng: { not: null },
    },
    select: { geocodedLat: true, geocodedLng: true },
  })

  const mapsKey = await getSetting("google_maps_api_key")
  const businessAddress = await getSetting("business_address")

  // Build monthly revenue (last 12 months)
  const now = new Date()
  const monthlyRevenue: { label: string; total: number }[] = []
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const label = d.toLocaleDateString(undefined, { month: "short", year: "2-digit" })
    const total = income
      .filter(({ at }) => at.getFullYear() === d.getFullYear() && at.getMonth() === d.getMonth())
      .reduce((s, i) => s + i.total, 0)
    monthlyRevenue.push({ label, total })
  }

  // Top repair types
  const typeCounts: Record<string, number> = {}
  tickets.forEach((t) => {
    const key = t.title.toLowerCase().slice(0, 40)
    typeCounts[key] = (typeCounts[key] ?? 0) + 1
  })
  const topTypes = Object.entries(typeCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([label, count]) => ({ label, count }))

  // Avg turnaround (INTAKE→CLOSED in days)
  const closedTickets = tickets.filter((t) => t.status === "CLOSED" && t.closedAt)
  const avgDays =
    closedTickets.length === 0
      ? 0
      : Math.round(
          closedTickets.reduce((s, t) => {
            const diff = new Date(t.closedAt!).getTime() - new Date(t.createdAt).getTime()
            return s + diff / 86400000
          }, 0) / closedTickets.length
        )

  const heatmapPoints = customers
    .filter((c) => c.geocodedLat != null && c.geocodedLng != null)
    .map((c) => ({ lat: c.geocodedLat!, lng: c.geocodedLng! }))

  return (
    <AnalyticsClient
      monthlyRevenue={monthlyRevenue}
      topTypes={topTypes}
      avgDays={avgDays}
      totalClosed={closedTickets.length}
      totalTickets={tickets.length}
      heatmapPoints={heatmapPoints}
      mapsApiKey={mapsKey ?? ""}
      businessAddress={businessAddress ?? ""}
    />
  )
}
