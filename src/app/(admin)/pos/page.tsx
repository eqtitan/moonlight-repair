import { prisma } from "@/lib/prisma"
import { getSettings } from "@/lib/settings"
import { createRetailSaleAction } from "./actions"
import { PosClient } from "./pos-client"
import { requireUser } from "@/lib/auth"

export default async function PosPage() {
  await requireUser()
  const [parts, customers, settings] = await Promise.all([
    prisma.part.findMany({
      where: { active: true },
      orderBy: [{ kind: "asc" }, { name: "asc" }],
      select: { id: true, name: true, sellPrice: true, quantityOnHand: true, kind: true, rateType: true },
    }),
    prisma.customer.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, phone: true },
    }),
    getSettings(["tax_rate_default"]),
  ])

  const taxRate = parseFloat(settings.tax_rate_default ?? "0") || 0

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Retail Sale</h1>
        <p className="text-sm text-zinc-500 mt-1">Sell a part or accessory to a walk-in customer without creating a repair ticket.</p>
      </div>
      <PosClient parts={parts} customers={customers} taxRate={taxRate} action={createRetailSaleAction} />
    </div>
  )
}
