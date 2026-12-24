import { prisma } from "@/lib/prisma"
import { notFound } from "next/navigation"
import Link from "next/link"
import { formatDate, formatDateTime, formatCurrency } from "@/lib/utils"
import { CustomerEditClient } from "./customer-edit-client"
import { updateCustomerAction } from "../actions"
import { requireUser } from "@/lib/auth"
import { referralSourceOptions } from "@/lib/referral-source-db"

const STATUS_COLORS: Record<string, string> = {
  INTAKE: "bg-zinc-700 text-zinc-300",
  DIAGNOSE: "bg-blue-900/60 text-blue-300",
  QUOTE_SENT: "bg-yellow-900/60 text-yellow-300",
  APPROVED: "bg-emerald-900/60 text-emerald-300",
  IN_REPAIR: "bg-violet-900/60 text-violet-300",
  READY: "bg-teal-900/60 text-teal-300",
  CLOSED: "bg-zinc-800 text-zinc-500",
  CANCELLED: "bg-red-900/60 text-red-300",
}

export default async function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser()
  const { id } = await params

  const customer = await prisma.customer.findUnique({
    where: { id },
    include: {
      devices: { orderBy: { createdAt: "desc" } },
      tickets: {
        orderBy: { createdAt: "desc" },
        include: { device: true, invoice: true },
      },
    },
  })

  if (!customer) notFound()

  const communications = await prisma.communication.findMany({
    where: { customerId: id },
    orderBy: { createdAt: "desc" },
    take: 20,
  })

  const boundUpdate = updateCustomerAction.bind(null, id)

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center gap-3">
        <Link href="/customers" className="text-zinc-500 hover:text-zinc-300 text-sm">← Customers</Link>
        <span className="text-zinc-700">/</span>
        <h1 className="text-xl font-bold text-white">{customer.name}</h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Edit form */}
        <div className="lg:col-span-2 bg-zinc-900 border border-zinc-800 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-zinc-300 mb-4">Contact Info</h2>
          <CustomerEditClient customer={customer} referralSources={await referralSourceOptions(customer.referralSourceId)} action={boundUpdate} />
        </div>

        {/* Info card */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-3 h-fit">
          <h2 className="text-sm font-semibold text-zinc-300">Summary</h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-zinc-500">Tickets</dt>
              <dd className="text-zinc-200">{customer.tickets.length}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-zinc-500">Devices</dt>
              <dd className="text-zinc-200">{customer.devices.length}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-zinc-500">Lifetime value</dt>
              <dd className="text-zinc-200">
                {formatCurrency(
                  customer.tickets.reduce(
                    (sum, t) => sum + (t.invoice?.status === "PAID" ? t.invoice.total : 0),
                    0
                  )
                )}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-zinc-500">Customer since</dt>
              <dd className="text-zinc-200">{formatDate(customer.createdAt)}</dd>
            </div>
            {customer.smsOptIn && (
              <div className="pt-1">
                <span className="text-xs text-teal-400 bg-teal-900/30 border border-teal-800/50 px-2 py-0.5 rounded-full">
                  SMS opt-in
                </span>
              </div>
            )}
          </dl>

          <div className="pt-2 border-t border-zinc-800">
            <Link
              href={`/tickets/new?customerId=${customer.id}`}
              className="block text-center py-2 bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium rounded-lg transition-colors"
            >
              + New ticket
            </Link>
          </div>
        </div>
      </div>

      {/* Ticket history */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
        <h2 className="text-sm font-semibold text-zinc-300 mb-4">Ticket History</h2>
        {customer.tickets.length === 0 ? (
          <p className="text-sm text-zinc-600">No tickets yet</p>
        ) : (
          <div className="space-y-2">
            {customer.tickets.map((ticket) => (
              <Link
                key={ticket.id}
                href={`/tickets/${ticket.id}`}
                className="flex items-center justify-between p-3 rounded-lg hover:bg-zinc-800 transition-colors"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-zinc-500">{ticket.ticketCode}</span>
                    <span className="text-sm text-zinc-200 font-medium">{ticket.title}</span>
                  </div>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    {ticket.device
                      ? `${ticket.device.brand ?? ""} ${ticket.device.model ?? ""}`.trim() || ticket.device.type
                      : "No device"}{" "}
                    · {formatDateTime(ticket.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-3 ml-4">
                  {ticket.invoice?.status === "PAID" && (
                    <span className="text-xs text-emerald-400">{formatCurrency(ticket.invoice.total)}</span>
                  )}
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0 ${
                      STATUS_COLORS[ticket.status] ?? "bg-zinc-700 text-zinc-300"
                    }`}
                  >
                    {ticket.status.replace("_", " ")}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Communication history */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
        <h2 className="text-sm font-semibold text-zinc-300 mb-4">Communication History</h2>
        {communications.length === 0 ? (
          <p className="text-sm text-zinc-600">No messages sent yet</p>
        ) : (
          <div className="space-y-2">
            {communications.map((c) => (
              <div key={c.id} className="flex items-start justify-between gap-3 p-3 rounded-lg bg-zinc-800/40">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${c.channel === "SMS" ? "bg-blue-900/60 text-blue-300" : "bg-violet-900/60 text-violet-300"}`}>
                      {c.channel}
                    </span>
                    {c.status === "FAILED" && (
                      <span className="text-xs text-red-400">failed</span>
                    )}
                    <span className="text-xs text-zinc-500">{c.recipient}</span>
                  </div>
                  {c.subject && <p className="text-sm text-zinc-300 mt-1">{c.subject}</p>}
                  <p className="text-xs text-zinc-500 mt-0.5 line-clamp-2">
                    {c.channel === "EMAIL" ? c.body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : c.body}
                  </p>
                </div>
                <span className="text-xs text-zinc-600 whitespace-nowrap flex-shrink-0">{formatDateTime(c.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
