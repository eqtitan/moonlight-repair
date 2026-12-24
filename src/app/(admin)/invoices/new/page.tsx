import { prisma } from "@/lib/prisma"
import { notFound, redirect } from "next/navigation"
import Link from "next/link"
import { getSetting } from "@/lib/settings"
import { InvoiceBuilderClient } from "./invoice-builder-client"
import { createInvoiceAction } from "../actions"
import { requireUser } from "@/lib/auth"
import { depositRemaining } from "@/lib/deposits"
import { roundCents } from "@/lib/money"
import { hasRole } from "@/lib/roles"

export default async function NewInvoicePage({
  searchParams,
}: {
  searchParams: Promise<{ ticketId?: string }>
}) {
  const user = await requireUser()
  const { ticketId } = await searchParams
  if (!ticketId) redirect("/tickets")

  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    include: { customer: true, device: true, parts: { include: { part: true } }, invoice: { include: { payments: true } }, deposits: true },
  })

  if (!ticket) notFound()
  // A voided invoice is rebuilt here ("Reissue"); any other one just opens.
  const voided = ticket.invoice?.status === "VOID" ? ticket.invoice : null
  if (ticket.invoice && !voided) redirect(`/invoices/${ticket.invoice.id}`)
  if (voided && !hasRole(user.role, "MANAGER")) redirect(`/invoices/${voided.id}`)

  const taxRate = parseFloat((await getSetting("tax_rate_default")) ?? "0") || 0
  const partNames = new Set(ticket.parts.map((tp) => tp.part.name))
  const reissue = voided
    ? {
        laborCost: voided.laborCost,
        taxRate: voided.taxRate,
        // Lines typed by hand on the voided invoice; the ticket's own parts are added fresh.
        extras: (JSON.parse(voided.lineItems) as { description: string; qty: number; unitPrice: number }[])
          .filter((l) => !partNames.has(l.description))
          .map((l) => ({ description: l.description, qty: l.qty, unitPrice: l.unitPrice })),
        keptPayments: roundCents(voided.payments.reduce((s, p) => s + p.amount, 0)),
        notes: voided.notes,
      }
    : undefined

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="flex items-center gap-3">
        <Link href={`/tickets/${ticketId}`} className="text-zinc-500 hover:text-zinc-300 text-sm">
          ← Ticket {ticket.ticketCode}
        </Link>
        <span className="text-zinc-700">/</span>
        <h1 className="text-xl font-bold text-white">{voided ? "Reissue Invoice" : "New Invoice"}</h1>
      </div>
      {voided && (
        <p className="text-sm text-zinc-300 bg-zinc-900 border border-zinc-800 rounded-xl p-4">
          This ticket&rsquo;s invoice was voided. Reissuing rebuilds it from the ticket&rsquo;s current parts, starting from the
          voided invoice&rsquo;s labor, tax and extra lines. The voided version is kept and linked from the invoice.
        </p>
      )}

      <InvoiceBuilderClient
        ticket={ticket}
        defaultTaxRate={taxRate}
        action={createInvoiceAction}
        openDeposits={roundCents(ticket.deposits.reduce((s, d) => s + depositRemaining(d), 0))}
        reissue={reissue}
      />
    </div>
  )
}
