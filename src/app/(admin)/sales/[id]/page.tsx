import { prisma } from "@/lib/prisma"
import { notFound } from "next/navigation"
import Link from "next/link"
import { formatCurrency, formatDateTime } from "@/lib/utils"
import { voidRetailSaleAction, sendSaleReceiptAction } from "../../pos/actions"
import { VoidSaleButton } from "./void-button"
import { SendReceiptButton } from "./send-receipt-button"
import { requireUser } from "@/lib/auth"

export default async function SaleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser()
  const { id } = await params

  const sale = await prisma.retailSale.findUnique({
    where: { id },
    include: { customer: true, items: { include: { part: true } } },
  })
  if (!sale) notFound()

  return (
    <div className="space-y-6 max-w-xl">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/sales" className="text-zinc-500 hover:text-zinc-300 text-sm">← Sales</Link>
          <span className="text-zinc-700">/</span>
          <h1 className="text-xl font-bold text-white">Sale receipt</h1>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/sales-receipt/${sale.id}`}
            target="_blank"
            className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-sm font-medium rounded-lg transition-colors"
          >
            Print receipt
          </Link>
          <SendReceiptButton
            canEmail={!!sale.customer?.email}
            canSms={!!(sale.customer?.smsOptIn && sale.customer.phone)}
            onSend={sendSaleReceiptAction.bind(null, sale.id)}
          />
          {sale.status !== "VOID" && (
            <VoidSaleButton onVoid={voidRetailSaleAction.bind(null, sale.id)} />
          )}
        </div>
      </div>

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-zinc-400">{formatDateTime(sale.createdAt)}</p>
            <p className="text-white font-medium">{sale.customer?.name ?? sale.guestName ?? "Walk-in customer"}</p>
          </div>
          {sale.status === "VOID" ? (
            <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-red-900/60 text-red-300">Void</span>
          ) : (
            <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-emerald-900/60 text-emerald-300">Completed</span>
          )}
        </div>

        <div className="border-t border-zinc-800 pt-3 space-y-2">
          {sale.items.map((item) => (
            <div key={item.id} className="flex justify-between text-sm">
              <span className="text-zinc-400">{item.part.name} ×{item.quantity}</span>
              <span className="text-zinc-300">{formatCurrency(item.unitPrice * item.quantity)}</span>
            </div>
          ))}
        </div>

        <div className="border-t border-zinc-800 pt-3 space-y-1 text-sm">
          <div className="flex justify-between text-zinc-400"><span>Subtotal</span><span>{formatCurrency(sale.subtotal)}</span></div>
          {sale.taxRate > 0 && <div className="flex justify-between text-zinc-400"><span>Tax ({sale.taxRate}%)</span><span>{formatCurrency(sale.taxAmount)}</span></div>}
          <div className="flex justify-between text-white font-semibold text-base pt-1"><span>Total</span><span>{formatCurrency(sale.total)}</span></div>
          <div className="flex justify-between text-zinc-500 text-xs pt-1"><span>Payment method</span><span>{sale.paymentMethod}</span></div>
        </div>

        {sale.notes && <p className="text-xs text-zinc-500 border-t border-zinc-800 pt-3">Notes: {sale.notes}</p>}
      </div>
    </div>
  )
}
