import { prisma } from "@/lib/prisma"
import { notFound } from "next/navigation"
import { getSettings } from "@/lib/settings"
import { formatCurrency, formatDateTime } from "@/lib/utils"
import { depositRemaining } from "@/lib/deposits"
import { requireUser } from "@/lib/auth"
import { PrintButton } from "@/app/receipt/[id]/print-button"

export const dynamic = "force-dynamic"

const CSS = `
  .receipt-screen { background: #fff; min-height: 100vh; }
  .receipt-page { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 14px; color: #111; background: #fff; padding: 40px; max-width: 520px; margin: auto; }
  .receipt-page .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; padding-bottom: 16px; border-bottom: 2px solid #111; gap: 16px; }
  .receipt-page h1 { font-size: 20px; font-weight: 700; }
  .receipt-page .muted { font-size: 12px; color: #555; margin-top: 2px; }
  .receipt-page .meta { text-align: right; }
  .receipt-page .meta strong { font-size: 18px; display: block; margin-bottom: 4px; }
  .receipt-page table { width: 100%; border-collapse: collapse; margin: 16px 0; }
  .receipt-page td { padding: 6px 0; font-size: 13px; }
  .receipt-page td:last-child { text-align: right; }
  .receipt-page tr.total td { font-size: 16px; font-weight: 700; border-top: 2px solid #111; padding-top: 8px; }
  .receipt-page .fine { margin-top: 24px; font-size: 12px; color: #333; border: 1px solid #e0e0e0; border-radius: 8px; padding: 12px 16px; }
  @media print { .receipt-page { padding: 20px; } .no-print { display: none; } }
`

const METHOD: Record<string, string> = { CASH: "Cash", CHECK: "Check", OTHER: "Other", SQUARE: "Square" }

export default async function DepositReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser()
  const { id } = await params
  const deposit = await prisma.deposit.findUnique({
    where: { id },
    include: { ticket: { include: { customer: true, device: true } } },
  })
  if (!deposit) notFound()
  const settings = await getSettings(["business_name", "business_phone", "business_email", "business_address"])
  const { ticket } = deposit
  const device = ticket.device ? [ticket.device.brand, ticket.device.model].filter(Boolean).join(" ") || ticket.device.type : null
  const left = depositRemaining(deposit)

  return (
    <div className="receipt-screen">
      <title>{`Deposit receipt — ${ticket.ticketCode}`}</title>
      <style>{CSS}</style>
      <div className="receipt-page">
        <PrintButton />
        <div className="header">
          <div>
            <h1>{settings.business_name ?? "Moonlight"}</h1>
            {settings.business_address && <p className="muted">{settings.business_address}</p>}
            {settings.business_phone && <p className="muted">{settings.business_phone}</p>}
            {settings.business_email && <p className="muted">{settings.business_email}</p>}
          </div>
          <div className="meta">
            <strong>DEPOSIT RECEIPT</strong>
            <p className="muted">Ticket: {ticket.ticketCode}</p>
            <p className="muted">{formatDateTime(deposit.createdAt)}</p>
          </div>
        </div>

        <p><strong>{ticket.customer.name}</strong></p>
        {ticket.customer.phone && <p className="muted">{ticket.customer.phone}</p>}
        <p className="muted">{ticket.title}{device ? ` · ${device}` : ""}</p>

        <table>
          <tbody>
            <tr><td>Method</td><td>{METHOD[deposit.method] ?? deposit.method}</td></tr>
            {deposit.note && <tr><td>Note</td><td>{deposit.note}</td></tr>}
            {deposit.takenBy && <tr><td>Received by</td><td>{deposit.takenBy}</td></tr>}
            {deposit.appliedAmount > 0 && <tr><td>Applied to invoice</td><td>{formatCurrency(deposit.appliedAmount)}</td></tr>}
            {deposit.refundedAmount > 0 && <tr><td>Refunded</td><td>{formatCurrency(deposit.refundedAmount)}</td></tr>}
            {(deposit.appliedAmount > 0 || deposit.refundedAmount > 0) && <tr><td>Still held</td><td>{formatCurrency(left)}</td></tr>}
            <tr className="total"><td>Deposit received</td><td>{formatCurrency(deposit.amount)}</td></tr>
          </tbody>
        </table>

        <div className="fine">
          This deposit will be credited toward your final invoice for ticket {ticket.ticketCode}. Keep this receipt for your records.
        </div>
      </div>
    </div>
  )
}
