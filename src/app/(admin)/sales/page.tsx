import { prisma } from "@/lib/prisma"
import Link from "next/link"
import { formatCurrency, formatDateTime } from "@/lib/utils"
import { requireUser } from "@/lib/auth"

export default async function SalesPage() {
  await requireUser()
  const sales = await prisma.retailSale.findMany({
    orderBy: { createdAt: "desc" },
    include: { customer: true, items: true },
    take: 200,
  })

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Retail Sales</h1>
          <p className="text-sm text-zinc-500 mt-1">Walk-in sales recorded outside the repair ticket flow.</p>
        </div>
        <Link href="/pos" className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium rounded-lg transition-colors">
          + New sale
        </Link>
      </div>

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-x-auto">
        {sales.length === 0 ? (
          <div className="py-12 text-center text-zinc-500">
            No sales yet.{" "}
            <Link href="/pos" className="text-violet-400 hover:text-violet-300">Ring up your first sale</Link>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-800">
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Date</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Customer</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Items</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Payment</th>
                <th className="text-right px-4 py-3 text-zinc-400 font-medium">Total</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {sales.map((s) => (
                <tr key={s.id} className={`hover:bg-zinc-800/40 transition-colors ${s.status === "VOID" ? "opacity-50" : ""}`}>
                  <td className="px-4 py-3">
                    <Link href={`/sales/${s.id}`} className="text-white hover:text-violet-300 font-medium">
                      {formatDateTime(s.createdAt)}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-zinc-400">{s.customer?.name ?? s.guestName ?? "Walk-in"}</td>
                  <td className="px-4 py-3 text-zinc-400">{s.items.length}</td>
                  <td className="px-4 py-3 text-zinc-400">{s.paymentMethod}</td>
                  <td className="px-4 py-3 text-right text-zinc-300">{formatCurrency(s.total)}</td>
                  <td className="px-4 py-3">
                    {s.status === "VOID" ? (
                      <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-red-900/60 text-red-300">Void</span>
                    ) : (
                      <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-emerald-900/60 text-emerald-300">Completed</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
