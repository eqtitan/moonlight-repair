import { formatDateOnly } from "@/lib/utils"
import { prisma } from "@/lib/prisma"
import { notFound } from "next/navigation"
import { getSetting } from "@/lib/settings"
import { QuoteResponse } from "./quote-response"
import { recordStatusMiss, statusLookupBlocked } from "@/lib/status-lookup"
import { getSettings } from "@/lib/settings"
import { quoteBreakdown } from "@/lib/quote"
import { formatCurrency } from "@/lib/utils"

export const dynamic = "force-dynamic"

const STATUS_INFO: Record<string, { label: string; description: string; icon: string }> = {
  INTAKE:    { label: "Device Received",      description: "We've received your device and logged it into our system.",    icon: "📥" },
  DIAGNOSE:  { label: "Diagnosing",           description: "Our technician is diagnosing the issue with your device.",     icon: "🔍" },
  QUOTE_SENT:{ label: "Quote Ready",          description: "We've assessed the issue and a repair quote is waiting for your approval.", icon: "📋" },
  APPROVED:  { label: "Repair Approved",      description: "You've approved the repair. We're getting started soon.",      icon: "✅" },
  IN_REPAIR: { label: "Repair in Progress",   description: "Your device is currently being repaired by our technician.",   icon: "🔧" },
  READY:     { label: "Ready for Pickup!",    description: "Your device has been repaired and is ready for pickup.",       icon: "🎉" },
  CLOSED:    { label: "Complete",             description: "This repair has been completed and closed.",                   icon: "✔" },
  CANCELLED: { label: "Cancelled",            description: "This repair ticket has been cancelled.",                       icon: "✕" },
}

const PIPELINE = ["INTAKE", "DIAGNOSE", "QUOTE_SENT", "APPROVED", "IN_REPAIR", "READY", "CLOSED"]

// One short word per step. The stepper used to take the first word of each
// label, which showed "Repair" twice and ran "Ready" into "Complete".
const STEP_LABELS: Record<string, string> = {
  INTAKE: "Received", DIAGNOSE: "Diagnosing", QUOTE_SENT: "Quote", APPROVED: "Approved",
  IN_REPAIR: "Repairing", READY: "Ready", CLOSED: "Done",
}

export default async function PublicStatusPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params

  // Someone guessing codes from one address gets "not found" for everything once over budget.
  if (await statusLookupBlocked()) notFound()

  const ticket = await prisma.ticket.findFirst({
    where: {
      OR: [
        { ticketCode: token.toUpperCase() },
        { device: { qrToken: token } },
      ],
    },
    // A permanent device QR resolves to that device's most recent ticket.
    orderBy: { createdAt: "desc" },
    include: {
      customer: { select: { id: true, name: true } },
      device: { select: { type: true, brand: true, model: true } },
      notes: { where: { isInternal: false }, orderBy: { createdAt: "asc" } },
      parts: { select: { quantity: true, unitPriceAtSale: true, part: { select: { name: true, taxable: true } } } },
    },
  })

  if (!ticket) {
    await recordStatusMiss()
    notFound()
  }

  // Repair history: other closed tickets for this customer
  const history = await prisma.ticket.findMany({
    where: {
      customerId: ticket.customer.id,
      id: { not: ticket.id },
      status: { in: ["CLOSED", "CANCELLED"] },
    },
    orderBy: { closedAt: "desc" },
    take: 3,
    include: { device: { select: { type: true, brand: true, model: true } } },
  })

  const businessName = (await getSetting("business_name")) ?? "Moonlight"
  const businessPhone = await getSetting("business_phone")

  // The customer approves a price, so show it: what we found, each line, and
  // the total with tax. Before this the page asked for approval of an amount
  // it never displayed.
  let quote: ReturnType<typeof quoteBreakdown> | null = null
  if (ticket.status === "QUOTE_SENT") {
    const { tax_rate_default } = await getSettings(["tax_rate_default"])
    quote = quoteBreakdown(
      ticket.parts.map((tp) => ({ qty: tp.quantity, unitPrice: tp.unitPriceAtSale, taxable: tp.part.taxable })),
      ticket.quoteAmount,
      parseFloat(tax_rate_default ?? "0") || 0,
    )
  }
  const info = STATUS_INFO[ticket.status] ?? STATUS_INFO["INTAKE"]
  const currentIndex = PIPELINE.indexOf(ticket.status)
  const deviceLabel = ticket.device
    ? [ticket.device.brand, ticket.device.model].filter(Boolean).join(" ") || ticket.device.type
    : "Device"

  const eta = ticket.estimatedCompletionDate
    ? formatDateOnly(ticket.estimatedCompletionDate, { weekday: "long", month: "long", day: "numeric" })
    : null

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col items-center py-12 px-4">
      <div className="w-full max-w-lg space-y-6">
        {/* Header */}
        <div className="text-center">
          <p className="text-zinc-500 text-sm mb-1">{businessName}</p>
          <h1 className="text-2xl font-bold text-white">Repair Status</h1>
          <p className="text-sm text-zinc-500 mt-1 font-mono">{ticket.ticketCode}</p>
        </div>

        {/* Device + status */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 text-center">
          <div className="text-4xl mb-2">{info.icon}</div>
          <h2 className="text-xl font-bold text-white mb-1">{info.label}</h2>
          <p className="text-sm text-zinc-400">{info.description}</p>
          <div className="mt-3 text-xs text-zinc-500">
            {ticket.customer.name} · {deviceLabel}
          </div>
          {eta && ticket.status !== "CLOSED" && ticket.status !== "CANCELLED" && (
            <div className="mt-3 inline-block px-3 py-1.5 bg-violet-950/40 border border-violet-700/40 rounded-lg text-sm text-violet-300">
              Est. ready: {eta}
            </div>
          )}
        </div>

        {/* Quote approval */}
        {quote && quote.quote != null && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-zinc-300">Your quote</h3>
            {ticket.diagnosis && (
              <p className="text-sm text-zinc-400 whitespace-pre-line">{ticket.diagnosis}</p>
            )}
            <div className="space-y-1.5 text-sm">
              {ticket.parts.map((tp, i) => (
                <div key={i} className="flex justify-between gap-3">
                  <span className="text-zinc-300">
                    {tp.part.name}{tp.quantity !== 1 && <span className="text-zinc-500"> ×{tp.quantity}</span>}
                  </span>
                  <span className="text-zinc-300">{formatCurrency(tp.quantity * tp.unitPriceAtSale)}</span>
                </div>
              ))}
              {quote.labor > 0 && (
                <div className="flex justify-between gap-3">
                  <span className="text-zinc-300">Labor</span>
                  <span className="text-zinc-300">{formatCurrency(quote.labor)}</span>
                </div>
              )}
            </div>
            <div className="border-t border-zinc-800 pt-2 space-y-1 text-sm">
              <div className="flex justify-between"><span className="text-zinc-500">Subtotal</span><span className="text-zinc-300">{formatCurrency(quote.subtotal)}</span></div>
              <div className="flex justify-between"><span className="text-zinc-500">Tax</span><span className="text-zinc-300">{formatCurrency(quote.tax)}</span></div>
              <div className="flex justify-between text-base font-bold"><span className="text-white">Total</span><span className="text-white">{formatCurrency(quote.total)}</span></div>
            </div>
            {ticket.warrantyDays > 0 && (
              <p className="text-xs text-zinc-500">Includes a {ticket.warrantyDays}-day warranty on this repair.</p>
            )}
          </div>
        )}
        {ticket.status === "QUOTE_SENT" && <QuoteResponse ticketCode={ticket.ticketCode} />}

        {/* Progress stepper */}
        {ticket.status !== "CANCELLED" && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
            {/* Equal columns, so all seven steps fit any width. Phones have no
                room for seven labels: they show the current one, the rest
                stay available to screen readers. */}
            <ol aria-label="Repair progress" className="flex">
              {PIPELINE.map((s, i) => {
                const done = i < currentIndex; const active = i === currentIndex
                return (
                  <li key={s} aria-current={active ? "step" : undefined} className="relative flex-1 min-w-0 flex flex-col items-center">
                    {i > 0 && (
                      <div className={`absolute top-3 right-1/2 w-full h-px ${i <= currentIndex ? "bg-emerald-700" : "bg-zinc-700"}`} />
                    )}
                    <div className={`relative z-10 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${done ? "bg-emerald-600 text-white" : active ? "bg-violet-600 text-white" : "bg-zinc-700 text-zinc-500"}`}>
                      {done ? "✓" : i + 1}
                    </div>
                    <span className={`text-xs mt-1 leading-tight whitespace-nowrap ${active ? "text-zinc-200" : "text-zinc-600 sr-only sm:not-sr-only sm:mt-1"}`}>
                      {STEP_LABELS[s] ?? s}
                    </span>
                  </li>
                )
              })}
            </ol>
          </div>
        )}

        {/* Customer-visible notes */}
        {ticket.notes.length > 0 && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-semibold text-zinc-300">Updates from our team</h3>
            {ticket.notes.map((note) => (
              <div key={note.id} className="text-sm text-zinc-400 border-l-2 border-violet-700 pl-3">
                <p className="text-xs text-zinc-600">
                  {new Date(note.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                </p>
                {note.content}
              </div>
            ))}
          </div>
        )}

        {/* Past repairs */}
        {history.length > 0 && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2">
            <h3 className="text-sm font-semibold text-zinc-300">Past repairs</h3>
            {history.map((h) => {
              const hDevice = h.device
                ? [h.device.brand, h.device.model].filter(Boolean).join(" ") || h.device.type
                : "Device"
              return (
                <a key={h.id} href={`/status/${h.ticketCode}`}
                  className="flex items-center justify-between text-sm hover:bg-zinc-800 -mx-2 px-2 py-1.5 rounded-lg transition-colors">
                  <div>
                    <span className="text-zinc-300">{h.title}</span>
                    <span className="ml-2 text-zinc-500 text-xs">{hDevice}</span>
                  </div>
                  <span className={`text-xs ${h.status === "CLOSED" ? "text-zinc-500" : "text-red-400"}`}>
                    {h.status === "CLOSED" ? "Completed" : "Cancelled"}
                  </span>
                </a>
              )
            })}
          </div>
        )}

        {/* Footer */}
        <p className="text-center text-xs text-zinc-600">
          Questions? Contact {businessName}
          {businessPhone && <> at <a href={`tel:${businessPhone.replace(/[^\d+]/g, "")}`} className="text-zinc-400 underline">{businessPhone}</a></>}
          {" "}with your ticket code: {ticket.ticketCode}
        </p>
      </div>
    </div>
  )
}
