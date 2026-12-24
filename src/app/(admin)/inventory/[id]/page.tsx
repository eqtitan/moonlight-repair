import { prisma } from "@/lib/prisma"
import { notFound } from "next/navigation"
import Link from "next/link"
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils"
import { updatePartAction, adjustStockAction } from "../actions"
import { PartForm } from "../part-form"
import { StockAdjustClient } from "./stock-adjust-client"
import { requireUser } from "@/lib/auth"

export default async function PartDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser()
  const { id } = await params

  const part = await prisma.part.findUnique({
    where: { id },
    include: {
      ticketParts: {
        orderBy: { id: "desc" },
        take: 10,
        include: { ticket: { include: { customer: true } } },
      },
      stockAdjustments: { orderBy: { createdAt: "desc" }, take: 20 },
    },
  })

  if (!part) notFound()

  const update = updatePartAction.bind(null, id)
  const adjust = adjustStockAction.bind(null, id)
  const isService = part.kind === "SERVICE"
  const isLow = !isService && part.quantityOnHand <= part.lowStockThreshold

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="flex items-center gap-3">
        <Link href="/inventory" className="text-zinc-500 hover:text-zinc-300 text-sm">← Catalog</Link>
        <span className="text-zinc-700">/</span>
        <h1 className="text-xl font-bold text-white">{part.name}</h1>
      </div>

      {/* Stock status — parts only */}
      {!isService && (
        <div className={`rounded-xl p-4 border flex items-center justify-between ${
          isLow ? "bg-yellow-950/20 border-yellow-800/40" : "bg-zinc-900 border-zinc-800"
        }`}>
          <div>
            <p className="text-xs text-zinc-500">Stock on hand</p>
            <p className={`text-3xl font-bold ${isLow ? "text-yellow-400" : "text-white"}`}>
              {part.quantityOnHand}
            </p>
            {isLow && <p className="text-xs text-yellow-600 mt-0.5">Below threshold ({part.lowStockThreshold})</p>}
          </div>
          <StockAdjustClient partId={id} currentQty={part.quantityOnHand} adjustAction={adjust} />
        </div>
      )}

      {/* Edit form */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6">
        <h2 className="text-sm font-semibold text-zinc-300 mb-4">{isService ? "Edit Service" : "Edit Part"}</h2>
        {!isService && part.onOrderQty > 0 && (
          <div className="mb-4 px-3 py-2 bg-blue-950/30 border border-blue-800/40 rounded-lg flex items-center justify-between text-sm">
            <span className="text-blue-300">{part.onOrderQty} unit{part.onOrderQty !== 1 ? "s" : ""} on order</span>
            {part.reorderUrl && (
              <a href={part.reorderUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-400 hover:text-blue-300 underline">
                Supplier link →
              </a>
            )}
          </div>
        )}
        <PartForm
          action={update}
          defaultValues={{
            kind: part.kind,
            name: part.name,
            sku: part.sku,
            description: part.description,
            sellPrice: part.sellPrice,
            taxable: part.taxable,
            active: part.active,
            rateType: part.rateType,
            quantityOnHand: part.quantityOnHand,
            costPrice: part.costPrice,
            lowStockThreshold: part.lowStockThreshold,
            onOrderQty: part.onOrderQty,
            reorderUrl: part.reorderUrl,
          }}
        />
      </div>

      {/* Stock history: manual changes and counts */}
      {!isService && part.stockAdjustments.length > 0 && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4" data-testid="stock-history">
          <h2 className="text-sm font-semibold text-zinc-300 mb-3">Stock history</h2>
          <div className="space-y-1.5">
            {part.stockAdjustments.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <div className="text-zinc-400">
                  <span className={`font-mono ${a.delta > 0 ? "text-emerald-400" : "text-red-400"}`}>{a.delta > 0 ? `+${a.delta}` : a.delta}</span>
                  <span className="ml-2 text-zinc-500">{a.before} → {a.after}</span>
                  <span className="ml-2">
                    {a.source === "COUNT" && a.countId ? <Link href={`/inventory/count/${a.countId}`} className="text-violet-400 hover:text-violet-300">{a.reason ?? "Stock count"}</Link> : (a.reason ?? "Adjusted")}
                  </span>
                </div>
                <span className="text-xs text-zinc-500">{a.createdBy ? `${a.createdBy} · ` : ""}{formatDateTime(a.createdAt)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Usage history */}
      {part.ticketParts.length > 0 && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
          <h2 className="text-sm font-semibold text-zinc-300 mb-3">Recent usage</h2>
          <div className="space-y-2">
            {part.ticketParts.map((tp) => (
              <div key={tp.id} className="flex items-center justify-between text-sm">
                <div>
                  <Link href={`/tickets/${tp.ticketId}`} className="text-zinc-300 hover:text-violet-300 font-mono text-xs">
                    {tp.ticket.ticketCode}
                  </Link>
                  <span className="ml-2 text-zinc-500">{tp.ticket.customer.name}</span>
                </div>
                <div className="text-right">
                  <span className="text-zinc-400">×{tp.quantity}</span>
                  <span className="ml-2 text-zinc-300">{formatCurrency(tp.unitPriceAtSale)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
