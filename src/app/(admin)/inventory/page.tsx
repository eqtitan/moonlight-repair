import { prisma } from "@/lib/prisma"
import Link from "next/link"
import { formatCurrency } from "@/lib/utils"
import { requireUser } from "@/lib/auth"

const TABS = [
  { key: "ALL", label: "All" },
  { key: "PART", label: "Parts" },
  { key: "SERVICE", label: "Services" },
]

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>
}) {
  await requireUser()
  const { type } = await searchParams
  const active = type === "PART" || type === "SERVICE" ? type : "ALL"

  const items = await prisma.part.findMany({
    // One-off ticket lines (kind CUSTOM) aren't catalog items.
    where: active === "ALL" ? { kind: { not: "CUSTOM" } } : { kind: active },
    orderBy: { name: "asc" },
  })

  // Low-stock only applies to physical parts.
  const lowStock = items.filter((p) => p.kind === "PART" && p.quantityOnHand <= p.lowStockThreshold)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">Catalog</h1>
        <div className="flex gap-2">
        <Link
          href="/inventory/count"
          className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-sm font-medium rounded-lg transition-colors"
        >
          Stock count
        </Link>
        <Link
          href="/inventory/new"
          className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium rounded-lg transition-colors"
        >
          + Add item
        </Link>
        </div>
      </div>

      <div className="flex gap-1 flex-wrap">
        {TABS.map(({ key, label }) => (
          <Link
            key={key}
            href={key === "ALL" ? "/inventory" : `/inventory?type=${key}`}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
              active === key ? "bg-violet-600 text-white" : "bg-zinc-800 text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {label}
          </Link>
        ))}
      </div>

      {lowStock.length > 0 && (
        <div className="bg-yellow-950/30 border border-yellow-800/60 rounded-xl px-4 py-3">
          <p className="text-yellow-300 text-sm font-medium mb-1">Low stock alert</p>
          <div className="flex flex-wrap gap-2">
            {lowStock.map((p) => (
              <Link
                key={p.id}
                href={`/inventory/${p.id}`}
                className="text-xs bg-yellow-900/40 text-yellow-300 px-2 py-0.5 rounded-full hover:bg-yellow-800/40"
              >
                {p.name} ({p.quantityOnHand})
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-x-auto">
        {items.length === 0 ? (
          <div className="py-12 text-center text-zinc-500">
            Nothing here yet.{" "}
            <Link href="/inventory/new" className="text-violet-400 hover:text-violet-300">Add your first item</Link>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-800">
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Name</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Type</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">SKU</th>
                <th className="text-right px-4 py-3 text-zinc-400 font-medium">Stock</th>
                <th className="text-right px-4 py-3 text-zinc-400 font-medium">Price</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {items.map((p) => {
                const isService = p.kind === "SERVICE"
                const isLow = !isService && p.quantityOnHand <= p.lowStockThreshold
                const priceLabel = isService && p.rateType === "HOURLY"
                  ? `${formatCurrency(p.sellPrice)}/hr`
                  : formatCurrency(p.sellPrice)
                return (
                  <tr key={p.id} className={`hover:bg-zinc-800/40 transition-colors ${p.active ? "" : "opacity-50"}`}>
                    <td className="px-4 py-3">
                      <Link href={`/inventory/${p.id}`} className="text-white hover:text-violet-300 font-medium">
                        {p.name}
                      </Link>
                      {!p.active && <span className="ml-2 text-xs text-zinc-600">inactive</span>}
                      {p.description && <div className="text-xs text-zinc-500">{p.description}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${isService ? "bg-violet-900/50 text-violet-300" : "bg-zinc-700 text-zinc-300"}`}>
                        {isService ? (p.rateType === "HOURLY" ? "Service · hourly" : "Service") : "Part"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-zinc-400 font-mono text-xs">{p.sku ?? "—"}</td>
                    <td className="px-4 py-3 text-right">
                      {isService ? (
                        <span className="text-zinc-600">—</span>
                      ) : (
                        <>
                          <span className={`font-mono ${isLow ? "text-yellow-400" : "text-zinc-300"}`}>{p.quantityOnHand}</span>
                          {isLow && <span className="ml-1 text-xs text-yellow-600">low</span>}
                        </>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right text-zinc-300">{priceLabel}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
