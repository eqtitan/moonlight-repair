import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { toCsv } from "@/lib/csv"
import { apiAuth } from "@/lib/api-auth"
import { localToday } from "@/lib/service-reminders"
import { completedSales, saleCustomer, saleNumber } from "@/lib/walk-in-sales"

export async function GET(req: NextRequest) {
  const auth = await apiAuth("MANAGER")
  if (auth instanceof NextResponse) return auth
  const from = req.nextUrl.searchParams.get("from")
  const to = req.nextUrl.searchParams.get("to")

  const period: { gte?: Date; lte?: Date } = {}
  if (from) period.gte = new Date(from + "T00:00:00")
  if (to) period.lte = new Date(to + "T23:59:59.999")

  const invoices = await prisma.invoice.findMany({
    where: { status: "PAID", ...(from || to ? { paidAt: period } : {}) },
    orderBy: { paidAt: "asc" },
    include: { ticket: { include: { customer: true } } },
  })

  const sales = await completedSales(period)

  const header = ["Paid Date", "Ticket or sale", "Customer", "Subtotal", "Tax Rate %", "Tax", "Total", "Method"]
  const invoiceRows = invoices.map((inv) => ({ at: inv.paidAt?.getTime() ?? 0, cells: [
    inv.paidAt ? localToday(new Date(inv.paidAt)) : "",
    inv.ticket.ticketCode,
    inv.ticket.customer.name,
    inv.subtotal.toFixed(2),
    inv.taxRate.toString(),
    inv.taxAmount.toFixed(2),
    inv.total.toFixed(2),
    inv.paymentMethod ?? "",
  ] }))
  // Walk-in sales are paid when they're rung up.
  const saleRows = sales.map((s) => ({ at: s.createdAt.getTime(), cells: [
    localToday(s.createdAt),
    saleNumber(s.id),
    saleCustomer(s),
    s.subtotal.toFixed(2),
    s.taxRate.toString(),
    s.taxAmount.toFixed(2),
    s.total.toFixed(2),
    s.paymentMethod,
  ] }))
  const rows: string[][] = [...invoiceRows, ...saleRows].sort((a, b) => a.at - b.at).map((r) => r.cells)

  const totalSum = [...invoices, ...sales].reduce((s, x) => s + x.total, 0)
  rows.push([])
  rows.push(["", "", "TOTAL", "", "", "", totalSum.toFixed(2), ""])

  const csv = toCsv(header, rows)

  const fname = `invoices-paid${from ? `-${from}` : ""}${to ? `-to-${to}` : ""}.csv`
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fname}"`,
    },
  })
}
