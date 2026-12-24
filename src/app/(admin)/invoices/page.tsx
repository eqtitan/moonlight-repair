import { prisma } from "@/lib/prisma"
import Link from "next/link"
import { formatCurrency, formatDate } from "@/lib/utils"
import type { InvoiceStatus } from "@/generated/prisma/enums"
import { ExportButton } from "./export-button"
import { requireUser } from "@/lib/auth"
import { hasRole } from "@/lib/roles"

const TABS: { status: string; label: string }[] = [
  { status: "ALL", label: "All" },
  { status: "DRAFT", label: "Draft" },
  { status: "SENT", label: "Sent" },
  { status: "PARTIAL", label: "Partial" },
  { status: "PAID", label: "Paid" },
  { status: "VOID", label: "Void" },
]

const STATUS_COLORS: Record<string, string> = {
  DRAFT: "bg-zinc-700 text-zinc-300",
  SENT: "bg-blue-900/60 text-blue-300",
  PARTIAL: "bg-amber-900/60 text-amber-300",
  PAID: "bg-emerald-900/60 text-emerald-300",
  VOID: "bg-zinc-800 text-zinc-500",
}

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>
}) {
  const user = await requireUser()
  const { status } = await searchParams
  const activeStatus: string = status ?? "ALL"

  const invoices = await prisma.invoice.findMany({
    where: activeStatus === "ALL" ? {} : { status: activeStatus as InvoiceStatus },
    orderBy: { createdAt: "desc" },
    include: { ticket: { include: { customer: true } } },
  })

  const now = new Date()

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">Invoices</h1>
        {hasRole(user.role, "MANAGER") && <ExportButton />}
      </div>

      <div className="flex gap-1 flex-wrap">
        {TABS.map(({ status: s, label }) => (
          <Link
            key={s}
            href={s === "ALL" ? "/invoices" : `/invoices?status=${s}`}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
              activeStatus === s
                ? "bg-violet-600 text-white"
                : "bg-zinc-800 text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {label}
          </Link>
        ))}
      </div>

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-x-auto">
        {invoices.length === 0 ? (
          <div className="py-12 text-center text-zinc-500">No invoices in this status</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-800">
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Ticket</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Customer</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Status</th>
                <th className="text-right px-4 py-3 text-zinc-400 font-medium">Total</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {invoices.map((inv) => {
                const daysSinceSent =
                  inv.status === "SENT"
                    ? Math.floor((now.getTime() - new Date(inv.createdAt).getTime()) / 86400000)
                    : 0
                const isOverdue = daysSinceSent > 7

                return (
                  <tr key={inv.id} className="hover:bg-zinc-800/40 transition-colors">
                    <td className="px-4 py-3">
                      <Link href={`/invoices/${inv.id}`} className="text-white hover:text-violet-300 font-mono text-xs">
                        {inv.ticket.ticketCode}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-zinc-400">{inv.ticket.customer.name}</td>
                    <td className="px-4 py-3">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLORS[inv.status] ?? ""}`}>
                        {inv.status}
                      </span>
                      {isOverdue && (
                        <span className="ml-2 text-xs text-red-400 font-medium">overdue</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right text-zinc-300 font-medium">{formatCurrency(inv.total)}</td>
                    <td className="px-4 py-3 text-zinc-500">{formatDate(inv.createdAt)}</td>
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
