import Link from "next/link"
import { notFound } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { requireUser } from "@/lib/auth"
import { hasRole } from "@/lib/roles"
import { formatCurrency, formatDateTime } from "@/lib/utils"
import { summarizeCount } from "@/lib/stock-count"
import { CountClient } from "./count-client"
import { saveCountLineAction, finishCountAction, cancelCountAction } from "../actions"

export default async function StockCountPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  const { id } = await params
  const count = await prisma.stockCount.findUnique({
    where: { id },
    include: {
      lines: { include: { part: { select: { name: true, sku: true, costPrice: true } } } },
      adjustments: { include: { part: { select: { name: true, costPrice: true } } }, orderBy: { createdAt: "asc" } },
    },
  })
  if (!count) notFound()

  const header = (
    <div className="flex items-center gap-3">
      <Link href="/inventory/count" className="text-zinc-500 hover:text-zinc-300 text-sm">← Stock counts</Link>
      <span className="text-zinc-700">/</span>
      <h1 className="text-xl font-bold text-white">
        {count.status === "OPEN" ? "Stock count" : `Stock count · ${count.status === "FINISHED" ? "finished" : "cancelled"}`}
      </h1>
    </div>
  )

  if (count.status === "OPEN") {
    const parts = await prisma.part.findMany({
      where: { kind: "PART", active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, sku: true, quantityOnHand: true, costPrice: true },
    })
    return (
      <div className="space-y-4 max-w-3xl">
        {header}
        <p className="text-xs text-zinc-500">Started {formatDateTime(count.startedAt)}{count.startedBy ? ` by ${count.startedBy}` : ""}. Each number saves when you leave its box.</p>
        <CountClient
          countId={count.id}
          parts={parts}
          lines={count.lines.map((l) => ({ partId: l.partId, expectedQty: l.expectedQty, countedQty: l.countedQty }))}
          canFinish={hasRole(user.role, "MANAGER")}
          saveLine={saveCountLineAction}
          finish={finishCountAction}
          cancel={cancelCountAction}
        />
      </div>
    )
  }

  const totalParts = await prisma.part.count({ where: { kind: "PART", active: true } })
  const summary = summarizeCount(
    count.lines.map((l) => ({ partId: l.partId, expectedQty: l.expectedQty, countedQty: l.countedQty })),
    count.lines.map((l) => ({ id: l.partId, costPrice: l.part.costPrice })),
    totalParts,
  )
  const applied = count.adjustments
  const value = applied.reduce((s, a) => s + a.delta * a.part.costPrice, 0)

  return (
    <div className="space-y-4 max-w-3xl">
      {header}
      <p className="text-sm text-zinc-400">
        Started {formatDateTime(count.startedAt)}{count.startedBy ? ` by ${count.startedBy}` : ""};
        {" "}{count.status === "FINISHED" ? "finished" : "cancelled"} {count.finishedAt ? formatDateTime(count.finishedAt) : ""}{count.finishedBy ? ` by ${count.finishedBy}` : ""}.
        {" "}{summary.counted} part{summary.counted === 1 ? "" : "s"} counted.
      </p>
      {count.status === "CANCELLED" ? (
        <p className="text-sm text-zinc-500 bg-zinc-900 border border-zinc-800 rounded-xl p-4">This count was cancelled; no stock was changed.</p>
      ) : applied.length === 0 ? (
        <p className="text-sm text-zinc-400 bg-zinc-900 border border-zinc-800 rounded-xl p-4">Everything counted matched. No stock was changed.</p>
      ) : (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-x-auto" data-testid="count-changes">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-zinc-500 border-b border-zinc-800">
                <th className="text-left px-4 py-2 font-medium">Part</th>
                <th className="text-right px-4 py-2 font-medium">Before</th>
                <th className="text-right px-4 py-2 font-medium">After</th>
                <th className="text-right px-4 py-2 font-medium">Change</th>
                <th className="text-right px-4 py-2 font-medium">Cost value</th>
              </tr>
            </thead>
            <tbody>
              {applied.map((a) => (
                <tr key={a.id} className="border-b border-zinc-800/60">
                  <td className="px-4 py-2"><Link href={`/inventory/${a.partId}`} className="text-zinc-300 hover:text-violet-300">{a.part.name}</Link></td>
                  <td className="px-4 py-2 text-right text-zinc-500">{a.before}</td>
                  <td className="px-4 py-2 text-right text-zinc-300">{a.after}</td>
                  <td className={`px-4 py-2 text-right font-mono ${a.delta > 0 ? "text-emerald-400" : "text-red-400"}`}>{a.delta > 0 ? `+${a.delta}` : a.delta}</td>
                  <td className="px-4 py-2 text-right text-zinc-400">{formatCurrency(a.delta * a.part.costPrice)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={4} className="px-4 py-2 text-right text-zinc-400">Net cost value</td>
                <td className="px-4 py-2 text-right font-semibold text-white">{formatCurrency(value)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  )
}
