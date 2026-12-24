import { prisma } from "@/lib/prisma"
import { TicketStatus } from "@/generated/prisma/enums"
import { formatCurrency, formatDateTime } from "@/lib/utils"
import Link from "next/link"
import { requireUser } from "@/lib/auth"
import { StickyNotes } from "@/components/sticky-notes"
import { addStickyNoteAction, setStickyNoteDoneAction } from "./board-actions"
import { localToday } from "@/lib/service-reminders"
import { salesTotalSince } from "@/lib/walk-in-sales"
import { loadSetupFacts } from "@/lib/setup-facts"
import { setupChecklist, remindersReady } from "@/lib/setup-checklist"
import { SetupChecklistCard } from "@/components/setup-checklist-card"
import { setSetupChecklistHiddenAction } from "./setup-actions"

async function getDashboardData() {
  const STALE_DAYS = 5
  const staleCutoff = new Date(Date.now() - STALE_DAYS * 24 * 60 * 60 * 1000)

  const dayStart = new Date(new Date().setHours(0, 0, 0, 0))
  const monthStart = new Date(dayStart.getFullYear(), dayStart.getMonth(), 1)

  const [
    activeTickets,
    readyTickets,
    todayRevenue,
    monthRevenue,
    lowStockParts,
    recentTickets,
    pendingAppointments,
    techWorkload,
    staleTickets,
    stickyNotes,
    todaySales,
    monthSales,
  ] = await Promise.all([
    prisma.ticket.count({
      where: { status: { notIn: [TicketStatus.CLOSED, TicketStatus.CANCELLED] } },
    }),
    prisma.ticket.count({ where: { status: TicketStatus.READY } }),
    prisma.invoice.aggregate({
      where: {
        status: "PAID",
        paidAt: { gte: dayStart },
      },
      _sum: { total: true },
    }),
    prisma.invoice.aggregate({
      where: {
        status: "PAID",
        paidAt: { gte: monthStart },
      },
      _sum: { total: true },
    }),
    // Only active physical parts have stock; services used to show as "0 left".
    prisma.part.findMany({ where: { kind: "PART", active: true }, orderBy: { quantityOnHand: "asc" } }).then((parts) =>
      parts.filter((p) => p.quantityOnHand <= p.lowStockThreshold).slice(0, 5)
    ),
    prisma.ticket.findMany({
      where: { status: { notIn: [TicketStatus.CLOSED, TicketStatus.CANCELLED] } },
      orderBy: { updatedAt: "desc" },
      take: 8,
      include: { customer: true, device: true },
    }),
    prisma.appointment.count({ where: { status: "PENDING" } }),
    prisma.technician.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      include: {
        _count: {
          select: {
            tickets: { where: { status: { notIn: [TicketStatus.CLOSED, TicketStatus.CANCELLED] } } },
          },
        },
      },
    }),
    prisma.ticket.findMany({
      where: {
        status: { notIn: [TicketStatus.CLOSED, TicketStatus.CANCELLED] },
        updatedAt: { lt: staleCutoff },
      },
      orderBy: { updatedAt: "asc" },
      take: 6,
      include: { customer: true },
    }),
    prisma.stickyNote.findMany({
      where: { doneAt: null },
      take: 100,
      orderBy: { createdAt: "desc" },
      include: { assignedTo: { select: { name: true } }, ticket: { select: { id: true, ticketCode: true } }, customer: { select: { id: true, name: true } } },
    }),
    salesTotalSince(dayStart),
    salesTotalSince(monthStart),
  ])

  return {
    activeTickets,
    readyTickets,
    todayRevenue: (todayRevenue._sum.total ?? 0) + todaySales,
    monthRevenue: (monthRevenue._sum.total ?? 0) + monthSales,
    lowStockParts,
    recentTickets,
    pendingAppointments,
    techWorkload,
    staleTickets,
    stickyNotes,
    staleDays: STALE_DAYS,
  }
}

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  INTAKE: { label: "Intake", color: "bg-zinc-700 text-zinc-300" },
  DIAGNOSE: { label: "Diagnosing", color: "bg-blue-900/60 text-blue-300" },
  QUOTE_SENT: { label: "Quote Sent", color: "bg-yellow-900/60 text-yellow-300" },
  APPROVED: { label: "Approved", color: "bg-emerald-900/60 text-emerald-300" },
  IN_REPAIR: { label: "In Repair", color: "bg-violet-900/60 text-violet-300" },
  READY: { label: "Ready", color: "bg-teal-900/60 text-teal-300" },
  CLOSED: { label: "Closed", color: "bg-zinc-800 text-zinc-500" },
  CANCELLED: { label: "Cancelled", color: "bg-red-900/60 text-red-300" },
}

export default async function DashboardPage() {
  const user = await requireUser()
  const [data, setup] = await Promise.all([
    getDashboardData(),
    // Setup is the owner's job; staff don't see the checklist.
    user.role === "ADMIN" ? loadSetupFacts() : Promise.resolve(null),
  ])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Dashboard</h1>
        <p className="text-zinc-500 text-sm mt-1">
          {new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
        </p>
      </div>

      {setup && (
        <SetupChecklistCard
          items={setupChecklist(setup.facts)}
          hidden={setup.hidden}
          remindersReady={remindersReady(setup.facts)}
          setHidden={setSetupChecklistHiddenAction}
        />
      )}

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Active Tickets" value={data.activeTickets} href="/tickets" />
        <StatCard label="Ready for Pickup" value={data.readyTickets} href="/tickets?status=READY" accent />
        <StatCard label="Today's Revenue" value={formatCurrency(data.todayRevenue)} href="/invoices" />
        <StatCard label="Month Revenue" value={formatCurrency(data.monthRevenue)} href="/invoices" />
      </div>

      <StickyNotes
        title="Shop board"
        notes={data.stickyNotes}
        technicians={data.techWorkload.map((t) => ({ id: t.id, name: t.name }))}
        serverToday={localToday()}
        showLinks
        askTicketCode
        emptyText="Nothing on the board. Add call-backs, parts to order and pickups here."
        add={addStickyNoteAction.bind(null, null)}
        setDone={setStickyNoteDoneAction}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent tickets */}
        <div className="lg:col-span-2 bg-zinc-900 border border-zinc-800 rounded-xl p-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-zinc-300">Active Tickets</h2>
            <Link href="/tickets/new" className="text-xs text-violet-400 hover:text-violet-300">
              + New ticket
            </Link>
          </div>
          {data.recentTickets.length === 0 ? (
            <p className="text-sm text-zinc-600 py-4 text-center">No active tickets</p>
          ) : (
            <div className="space-y-2">
              {data.recentTickets.map((ticket) => {
                const s = STATUS_LABELS[ticket.status] ?? STATUS_LABELS.INTAKE
                return (
                  <Link
                    key={ticket.id}
                    href={`/tickets/${ticket.id}`}
                    className="flex items-center justify-between p-3 rounded-lg hover:bg-zinc-800 transition-colors group"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono text-zinc-500">{ticket.ticketCode}</span>
                        <span className="text-sm font-medium text-zinc-200 truncate">{ticket.title}</span>
                      </div>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        {ticket.customer.name}
                        {ticket.device ? ` · ${ticket.device.brand ?? ""} ${ticket.device.model ?? ""}`.trim() : ""}
                      </p>
                    </div>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ml-3 flex-shrink-0 ${s.color}`}>
                      {s.label}
                    </span>
                  </Link>
                )
              })}
            </div>
          )}
        </div>

        {/* Right column */}
        <div className="space-y-4">
          {/* Stale tickets */}
          {data.staleTickets.length > 0 && (
            <div className="bg-amber-950/30 border border-amber-800/40 rounded-xl p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-amber-300">Needs Attention</h2>
                <span className="text-xs text-amber-600">{data.staleDays}+ days idle</span>
              </div>
              <div className="space-y-2">
                {data.staleTickets.map((ticket) => {
                  const days = Math.floor((Date.now() - new Date(ticket.updatedAt).getTime()) / 86400000)
                  const s = STATUS_LABELS[ticket.status] ?? STATUS_LABELS.INTAKE
                  return (
                    <Link
                      key={ticket.id}
                      href={`/tickets/${ticket.id}`}
                      className="flex items-center justify-between gap-2 group"
                    >
                      <div className="min-w-0">
                        <span className="text-sm text-zinc-200 truncate group-hover:text-amber-300">{ticket.title}</span>
                        <p className="text-xs text-zinc-500">{ticket.customer.name} · {s.label}</p>
                      </div>
                      <span className="text-xs text-amber-400 font-medium flex-shrink-0">{days}d</span>
                    </Link>
                  )
                })}
              </div>
            </div>
          )}

          {/* Low stock */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-zinc-300">Low Stock</h2>
              <Link href="/inventory" className="text-xs text-violet-400 hover:text-violet-300">View all</Link>
            </div>
            {data.lowStockParts.length === 0 ? (
              <p className="text-xs text-zinc-600">All parts stocked</p>
            ) : (
              <div className="space-y-2">
                {data.lowStockParts.map((part) => (
                  <div key={part.id} className="flex items-center justify-between">
                    <span className="text-sm text-zinc-300 truncate">{part.name}</span>
                    <span className="text-xs text-red-400 font-medium ml-2">{part.quantityOnHand} left</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Tech workload */}
          {data.techWorkload.length > 0 && (
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-zinc-300">Team Workload</h2>
                <Link href="/tickets" className="text-xs text-violet-400 hover:text-violet-300">View all</Link>
              </div>
              <div className="space-y-2">
                {data.techWorkload.map((tech) => {
                  const count = tech._count.tickets
                  const max = Math.max(...data.techWorkload.map((t) => t._count.tickets), 1)
                  return (
                    <Link
                      key={tech.id}
                      href={`/tickets?tech=${tech.id}`}
                      className="flex items-center gap-3 group"
                    >
                      <span className="text-sm text-zinc-300 w-24 truncate group-hover:text-violet-300">{tech.name}</span>
                      <div className="flex-1 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-violet-600 rounded-full"
                          style={{ width: `${(count / max) * 100}%` }}
                        />
                      </div>
                      <span className="text-xs text-zinc-500 w-6 text-right">{count}</span>
                    </Link>
                  )
                })}
                <Link
                  href="/tickets?tech=unassigned"
                  className="flex items-center gap-3 group"
                >
                  <span className="text-sm text-zinc-500 w-24 truncate group-hover:text-zinc-300">Unassigned</span>
                  <div className="flex-1" />
                </Link>
              </div>
            </div>
          )}

          {/* Pending appointments */}
          {data.pendingAppointments > 0 && (
            <Link
              href="/appointments"
              className="block bg-amber-950/40 border border-amber-800/50 rounded-xl p-4 hover:bg-amber-950/60 transition-colors"
            >
              <p className="text-sm font-semibold text-amber-300">
                {data.pendingAppointments} pending {data.pendingAppointments === 1 ? "appointment" : "appointments"}
              </p>
              <p className="text-xs text-amber-500 mt-1">Tap to review and confirm</p>
            </Link>
          )}
        </div>
      </div>
    </div>
  )
}

function StatCard({
  label,
  value,
  href,
  accent,
}: {
  label: string
  value: string | number
  href: string
  accent?: boolean
}) {
  return (
    <Link
      href={href}
      className={`block p-4 rounded-xl border transition-colors ${
        accent
          ? "bg-teal-950/40 border-teal-800/50 hover:bg-teal-950/60"
          : "bg-zinc-900 border-zinc-800 hover:bg-zinc-800"
      }`}
    >
      <p className="text-xs text-zinc-500 font-medium">{label}</p>
      <p className={`text-2xl font-bold mt-1 ${accent ? "text-teal-300" : "text-white"}`}>{value}</p>
    </Link>
  )
}
