import { prisma } from "@/lib/prisma"
import Link from "next/link"
import { formatDate, formatCurrency } from "@/lib/utils"
import type { TicketStatus } from "@/generated/prisma/enums"
import { TicketSearchBar } from "./ticket-search-bar"
import { TicketQuickStatus } from "./ticket-quick-status"
import { getCurrentUser, requireUser } from "@/lib/auth"
import { benchStyle } from "@/lib/benches"

const TABS: { status: string; label: string }[] = [
  { status: "ALL", label: "All" },
  { status: "INTAKE", label: "Intake" },
  { status: "DIAGNOSE", label: "Diagnosing" },
  { status: "QUOTE_SENT", label: "Quote Sent" },
  { status: "APPROVED", label: "Approved" },
  { status: "IN_REPAIR", label: "In Repair" },
  { status: "READY", label: "Ready" },
  { status: "CLOSED", label: "Closed" },
]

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

export default async function TicketsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; tech?: string; bench?: string }>
}) {
  await requireUser()
  const { status, q, tech, bench } = await searchParams
  // "none" = tickets with no location set
  const benchFilter = bench ?? ""
  const activeStatus: string = status ?? "ALL"
  const query = q?.trim() ?? ""
  const currentUser = await getCurrentUser()
  // "mine" resolves to the logged-in technician's id
  const techFilter = tech === "mine" ? (currentUser?.uid ?? "") : (tech ?? "")

  const [tickets, technicians, benches] = await Promise.all([
    prisma.ticket.findMany({
      where: {
        ...(activeStatus === "ALL"
          ? { status: { notIn: ["CANCELLED"] } }
          : { status: activeStatus as TicketStatus }),
        ...(techFilter === "unassigned"
          ? { assignedToId: null }
          : techFilter
          ? { assignedToId: techFilter }
          : {}),
        ...(benchFilter === "none" ? { benchId: null } : benchFilter ? { benchId: benchFilter } : {}),
        ...(query
          ? {
              OR: [
                { title: { contains: query } },
                { ticketCode: { contains: query } },
                { customer: { name: { contains: query } } },
                { device: { brand: { contains: query } } },
                { device: { model: { contains: query } } },
              ],
            }
          : {}),
      },
      orderBy: { updatedAt: "desc" },
      include: { customer: true, device: true, invoice: true, assignedTo: true, bench: true },
    }),
    prisma.technician.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.bench.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
  ])

  // Keep the other filters when switching one.
  function href(change: { status?: string; bench?: string }) {
    const params = new URLSearchParams()
    const st = change.status ?? activeStatus
    const be = change.bench ?? benchFilter
    if (st !== "ALL") params.set("status", st)
    if (query) params.set("q", query)
    if (techFilter) params.set("tech", techFilter)
    if (be) params.set("bench", be)
    return `/tickets${params.toString() ? `?${params}` : ""}`
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">Tickets</h1>
        <div className="flex items-center gap-2">
          {currentUser && currentUser.uid !== "admin" && (
            <Link
              href="/tickets?tech=mine"
              className={`px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                tech === "mine"
                  ? "bg-violet-600 text-white"
                  : "bg-zinc-800 text-zinc-300 hover:text-white"
              }`}
            >
              My tickets
            </Link>
          )}
          <Link
            href="/tickets/new"
            className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium rounded-lg transition-colors"
          >
            + New ticket
          </Link>
        </div>
      </div>

      {/* Status tabs */}
      <div className="flex gap-1 flex-wrap">
        {TABS.map(({ status: s, label }) => {
          return (
            <Link
              key={s}
              href={href({ status: s })}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                activeStatus === s
                  ? "bg-violet-600 text-white"
                  : "bg-zinc-800 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {label}
            </Link>
          )
        })}
      </div>

      {/* Location filter */}
      {benches.length > 0 && (
        <div className="flex gap-1 flex-wrap items-center" data-testid="bench-filter">
          <span className="text-xs text-zinc-500 mr-1">Location:</span>
          {[{ id: "", name: "Any", color: "" }, ...benches, { id: "none", name: "Not set", color: "" }].map((b) => (
            <Link key={b.id || "any"} href={href({ bench: b.id })}
              className={`px-2.5 py-1 text-xs rounded-full border transition-colors ${
                benchFilter === b.id ? "bg-violet-600 border-violet-500 text-white" : b.color ? benchStyle(b.color).chip : "bg-zinc-800 border-zinc-700 text-zinc-400 hover:text-zinc-200"
              }`}>
              {b.name}
            </Link>
          ))}
        </div>
      )}

      {/* Search + tech filter */}
      <TicketSearchBar
        defaultQuery={query}
        defaultTech={techFilter}
        technicians={technicians}
        status={activeStatus}
        bench={benchFilter}
      />

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-x-auto">
        {tickets.length === 0 ? (
          <div className="py-12 text-center text-zinc-500">
            {query || techFilter || benchFilter ? "No tickets match your search" : "No tickets in this status"}
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-800">
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Code</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Issue</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Customer</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Device</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Assigned</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Status</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Quote</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {tickets.map((t) => (
                <tr key={t.id} className="hover:bg-zinc-800/40 transition-colors">
                  <td className="px-4 py-3 font-mono text-xs text-zinc-500">{t.ticketCode}</td>
                  <td className="px-4 py-3">
                    <Link href={`/tickets/${t.id}`} className="text-white hover:text-violet-300 font-medium">
                      {t.title}
                    </Link>
                    {t.bench && (
                      <span className={`ml-2 text-[11px] px-1.5 py-0.5 rounded-full border whitespace-nowrap ${benchStyle(t.bench.color).chip}`}>{t.bench.name}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <Link href={`/customers/${t.customerId}`} className="text-zinc-400 hover:text-zinc-200">
                      {t.customer.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-zinc-400">
                    {t.device
                      ? `${t.device.brand ?? ""} ${t.device.model ?? ""}`.trim() || t.device.type
                      : "—"}
                  </td>
                  <td className="px-4 py-3 text-zinc-400">
                    {t.assignedTo ? (
                      <span className="text-xs bg-violet-900/40 text-violet-300 px-2 py-0.5 rounded-full">
                        {t.assignedTo.name}
                      </span>
                    ) : (
                      <span className="text-zinc-600">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <TicketQuickStatus ticketId={t.id} initialStatus={t.status as TicketStatus} />
                  </td>
                  <td className="px-4 py-3 text-zinc-400">
                    {t.quoteAmount != null ? formatCurrency(t.quoteAmount) : "—"}
                  </td>
                  <td className="px-4 py-3 text-zinc-500">{formatDate(t.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
