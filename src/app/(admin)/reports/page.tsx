import { prisma } from "@/lib/prisma"
import { formatCurrency, formatDateTime } from "@/lib/utils"
import Link from "next/link"
import { requireUser } from "@/lib/auth"
import { summarizeBySource } from "@/lib/referral-sources"
import { completedSales, saleCustomer, saleNumber } from "@/lib/walk-in-sales"
import { addDays, isDateString, localToday } from "@/lib/service-reminders"

export const dynamic = "force-dynamic"

const METHOD_COLORS: Record<string, string> = {
  CASH: "bg-emerald-900/60 text-emerald-300",
  CHECK: "bg-blue-900/60 text-blue-300",
  SQUARE: "bg-violet-900/60 text-violet-300",
  OTHER: "bg-zinc-700 text-zinc-300",
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>
}) {
  await requireUser()
  const { date } = await searchParams
  // Default to today in the shop's time zone. Date string is YYYY-MM-DD; the
  // day's bounds below are local too, so the two always agree.
  const day = date && isDateString(date) ? date : localToday()
  const start = new Date(`${day}T00:00:00`)
  const end = new Date(`${day}T23:59:59.999`)

  // Money in the drawer that day: invoice payments and walk-in sales, plus deposits on the day
  // they were taken, minus deposits handed back. A payment that is a deposit
  // being applied was already counted on the deposit's day, so skip it here.
  const [invoicePayments, depositsTaken, depositsRefunded, walkInSales, customersForSources] = await Promise.all([
    prisma.payment.findMany({
      where: { createdAt: { gte: start, lte: end }, depositId: null },
      orderBy: { createdAt: "asc" },
      include: { invoice: { include: { ticket: { include: { customer: true } } } } },
    }),
    prisma.deposit.findMany({
      where: { createdAt: { gte: start, lte: end } },
      include: { ticket: { include: { customer: true } } },
    }),
    prisma.deposit.findMany({
      where: { refundedAt: { gte: start, lte: end } },
      include: { ticket: { include: { customer: true } } },
    }),
    completedSales({ gte: start, lte: end }),
    prisma.customer.findMany({
      select: {
        referralSource: { select: { name: true } },
        tickets: { select: { invoice: { select: { amountPaid: true, status: true } } } },
      },
    }),
  ])

  type Row = { id: string; at: Date; ticketCode: string; href: string; customer: string; method: string; note: string | null; amount: number }
  const payments: Row[] = [
    ...invoicePayments.map((p) => ({
      id: p.id, at: p.createdAt, ticketCode: p.invoice.ticket.ticketCode, href: `/invoices/${p.invoiceId}`,
      customer: p.invoice.ticket.customer.name, method: p.method, note: p.note, amount: p.amount,
    })),
    ...depositsTaken.map((d) => ({
      id: `dep-${d.id}`, at: d.createdAt, ticketCode: d.ticket.ticketCode, href: `/tickets/${d.ticketId}`,
      customer: d.ticket.customer.name, method: d.method, note: `Deposit${d.note ? ` — ${d.note}` : ""}`, amount: d.amount,
    })),
    ...depositsRefunded.map((d) => ({
      id: `ref-${d.id}`, at: d.refundedAt!, ticketCode: d.ticket.ticketCode, href: `/tickets/${d.ticketId}`,
      customer: d.ticket.customer.name, method: d.method, note: "Deposit refunded", amount: -d.refundedAmount,
    })),
    ...walkInSales.map((s) => ({
      id: `sale-${s.id}`, at: s.createdAt, ticketCode: saleNumber(s.id), href: `/sales/${s.id}`,
      customer: saleCustomer(s), method: s.paymentMethod, note: "Walk-in sale", amount: s.total,
    })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime())

  const bySource = summarizeBySource(customersForSources.map((c) => ({
    sourceName: c.referralSource?.name ?? null,
    paid: c.tickets.reduce((s, t) => s + (t.invoice && t.invoice.status !== "VOID" ? t.invoice.amountPaid : 0), 0),
  })))

  const byMethod = new Map<string, { count: number; total: number }>()
  let grandTotal = 0
  for (const p of payments) {
    const m = byMethod.get(p.method) ?? { count: 0, total: 0 }
    m.count++
    m.total += p.amount
    byMethod.set(p.method, m)
    grandTotal += p.amount
  }

  const prevDay = addDays(day, -1)
  const nextDay = addDays(day, 1)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Daily Cash Report</h1>
          <p className="text-zinc-500 text-sm mt-1">Payments, deposits and walk-in sales on {day}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href={`/reports?date=${prevDay}`} className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-sm rounded-lg">← Prev</Link>
          <form className="contents">
            <input
              type="date"
              name="date"
              defaultValue={day}
              className="px-3 py-1.5 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
            <button className="px-3 py-1.5 bg-violet-600 hover:bg-violet-500 text-white text-sm rounded-lg">Go</button>
          </form>
          <Link href={`/reports?date=${nextDay}`} className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-sm rounded-lg">Next →</Link>
        </div>
      </div>

      {/* Totals by method */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {["CASH", "CHECK", "SQUARE", "OTHER"].map((m) => {
          const data = byMethod.get(m) ?? { count: 0, total: 0 }
          return (
            <div key={m} className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
              <p className="text-xs text-zinc-500 font-medium">{m}</p>
              <p className="text-2xl font-bold text-white mt-1">{formatCurrency(data.total)}</p>
              <p className="text-xs text-zinc-600 mt-0.5">{data.count} payment{data.count === 1 ? "" : "s"}</p>
            </div>
          )
        })}
      </div>

      <div className="bg-violet-950/30 border border-violet-800/40 rounded-xl p-4 flex items-center justify-between">
        <span className="text-sm font-semibold text-violet-200">Total collected</span>
        <span className="text-2xl font-bold text-white">{formatCurrency(grandTotal)}</span>
      </div>

      {/* Detail */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          {payments.length === 0 ? (
            <div className="py-12 text-center text-zinc-500">No payments recorded on this day</div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800">
                  <th className="text-left px-4 py-3 text-zinc-400 font-medium">Time</th>
                  <th className="text-left px-4 py-3 text-zinc-400 font-medium">Ticket or sale</th>
                  <th className="text-left px-4 py-3 text-zinc-400 font-medium">Customer</th>
                  <th className="text-left px-4 py-3 text-zinc-400 font-medium">Method</th>
                  <th className="text-left px-4 py-3 text-zinc-400 font-medium">Note</th>
                  <th className="text-right px-4 py-3 text-zinc-400 font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-zinc-800/40 transition-colors">
                    <td className="px-4 py-3 text-zinc-500 whitespace-nowrap">{formatDateTime(p.at)}</td>
                    <td className="px-4 py-3">
                      <Link href={p.href} className="text-zinc-300 hover:text-violet-300 font-mono text-xs">
                        {p.ticketCode}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-zinc-400">{p.customer}</td>
                    <td className="px-4 py-3">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${METHOD_COLORS[p.method] ?? METHOD_COLORS.OTHER}`}>
                        {p.method}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-zinc-500">{p.note ?? "—"}</td>
                    <td className="px-4 py-3 text-right text-zinc-200 font-medium">{formatCurrency(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Where customers come from (all time) */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden" data-testid="source-report">
        <div className="px-4 py-3 border-b border-zinc-800">
          <h2 className="text-sm font-semibold text-zinc-200">How customers heard about us</h2>
          <p className="text-xs text-zinc-500">All customers, with what they&apos;ve paid on invoices so far.</p>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-zinc-800">
              <th className="text-left px-4 py-2 text-zinc-400 font-medium">Source</th>
              <th className="text-right px-4 py-2 text-zinc-400 font-medium">Customers</th>
              <th className="text-right px-4 py-2 text-zinc-400 font-medium">Paid</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {bySource.map((r) => (
              <tr key={r.name}>
                <td className="px-4 py-2 text-zinc-300">{r.name}</td>
                <td className="px-4 py-2 text-right text-zinc-300">{r.customers}</td>
                <td className="px-4 py-2 text-right text-zinc-200">{formatCurrency(r.revenue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
