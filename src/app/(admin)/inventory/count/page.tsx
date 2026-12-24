import Link from "next/link"
import { prisma } from "@/lib/prisma"
import { requireUser } from "@/lib/auth"
import { formatCurrency, formatDateTime } from "@/lib/utils"
import { startCountAction } from "./actions"

export default async function StockCountsPage() {
  await requireUser()
  const counts = await prisma.stockCount.findMany({
    orderBy: { startedAt: "desc" },
    take: 50,
    include: {
      _count: { select: { lines: true } },
      adjustments: { select: { delta: true, part: { select: { costPrice: true } } } },
    },
  })
  const open = counts.find((c) => c.status === "OPEN")

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center gap-3">
        <Link href="/inventory" className="text-zinc-500 hover:text-zinc-300 text-sm">← Catalog</Link>
        <span className="text-zinc-700">/</span>
        <h1 className="text-xl font-bold text-white">Stock counts</h1>
      </div>

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-zinc-400">
          {open
            ? `A count is in progress (${open._count.lines} counted so far).`
            : "Count what's on the shelves. Moonlight shows the differences, and a manager applies them in one go."}
        </p>
        <form action={startCountAction}>
          <button type="submit" className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium rounded-lg transition-colors">
            {open ? "Continue count" : "Start a count"}
          </button>
        </form>
      </div>

      {counts.filter((c) => c.status !== "OPEN").length > 0 && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl divide-y divide-zinc-800" data-testid="past-counts">
          {counts.filter((c) => c.status !== "OPEN").map((c) => {
            const units = c.adjustments.reduce((s, a) => s + Math.abs(a.delta), 0)
            const value = c.adjustments.reduce((s, a) => s + a.delta * a.part.costPrice, 0)
            return (
              <Link key={c.id} href={`/inventory/count/${c.id}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm hover:bg-zinc-800/50">
                <span className="text-zinc-300">
                  {formatDateTime(c.finishedAt ?? c.startedAt)}
                  <span className={`ml-2 text-xs px-2 py-0.5 rounded-full ${c.status === "FINISHED" ? "bg-emerald-900/50 text-emerald-300" : "bg-zinc-800 text-zinc-500"}`}>
                    {c.status === "FINISHED" ? "Finished" : "Cancelled"}
                  </span>
                </span>
                <span className="text-zinc-500">
                  {c._count.lines} counted
                  {c.status === "FINISHED" && ` · ${c.adjustments.length} changed (${units} units, ${value >= 0 ? "+" : "−"}${formatCurrency(Math.abs(value))})`}
                  {c.finishedBy && ` · ${c.finishedBy}`}
                </span>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
