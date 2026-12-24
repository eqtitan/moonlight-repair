import { prisma } from "@/lib/prisma"
import { notFound } from "next/navigation"
import { getSettings } from "@/lib/settings"
import { formatCurrency, formatDate } from "@/lib/utils"
import { PrintButton } from "./print-button"
import { requireUser } from "@/lib/auth"

export const dynamic = "force-dynamic"

const RECEIPT_CSS = `
  .receipt-screen { background: #fff; min-height: 100vh; }
  .receipt-page { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 14px; color: #111; background: #fff; padding: 40px; max-width: 680px; margin: auto; }
  .receipt-page * { box-sizing: border-box; }
  .receipt-page .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 32px; padding-bottom: 16px; border-bottom: 2px solid #111; }
  .receipt-page .business h1 { font-size: 20px; font-weight: 700; }
  .receipt-page .business p { font-size: 12px; color: #555; margin-top: 2px; }
  .receipt-page .receipt-meta { text-align: right; font-size: 12px; color: #555; }
  .receipt-page .receipt-meta strong { font-size: 18px; color: #111; font-weight: 700; display: block; margin-bottom: 4px; }
  .receipt-page .customer-box { background: #f5f5f5; border-radius: 8px; padding: 16px; margin-bottom: 24px; }
  .receipt-page .customer-box h3 { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: #888; margin-bottom: 8px; }
  .receipt-page table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
  .receipt-page th { text-align: left; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: #888; padding: 8px 0; border-bottom: 1px solid #e0e0e0; }
  .receipt-page td { padding: 10px 0; border-bottom: 1px solid #f0f0f0; font-size: 13px; }
  .receipt-page .totals { margin-left: auto; width: 240px; }
  .receipt-page .totals tr td { border: none; padding: 4px 0; font-size: 13px; }
  .receipt-page .totals tr td:first-child { color: #555; }
  .receipt-page .totals tr.total td { font-size: 16px; font-weight: 700; border-top: 2px solid #111; padding-top: 8px; }
  .receipt-page .paid-badge { display: inline-block; background: #16a34a; color: #fff; font-size: 12px; font-weight: 700; padding: 2px 10px; border-radius: 999px; text-transform: uppercase; letter-spacing: 0.05em; margin-left: 8px; vertical-align: middle; }
  .receipt-page .service-box { margin-top: 24px; padding: 12px 16px; border: 1px solid #e0e0e0; border-radius: 8px; font-size: 12px; color: #333; }
  .receipt-page .service-box h3 { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: #888; margin-bottom: 4px; }
  .receipt-page .service-box p + h3 { margin-top: 10px; }
  .receipt-page .footer { margin-top: 40px; padding-top: 16px; border-top: 1px solid #e0e0e0; font-size: 11px; color: #888; text-align: center; }
  @media print {
    .receipt-page { padding: 20px; }
    .no-print { display: none; }
  }
`

type ReceiptLine = { description: string; qty: number; unitPrice: number }

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser()
  const { id } = await params
  const invoice = await prisma.invoice.findUnique({
    where: { id },
    include: { ticket: { include: { customer: true, device: true } } },
  })
  if (!invoice) notFound()

  const settings = await getSettings(["business_name", "business_phone", "business_email", "business_address"])
  const lineItems = JSON.parse(invoice.lineItems ?? "[]") as ReceiptLine[]

  return (
    <div className="receipt-screen">
      {/* React 19 hoists <style>/<title> to <head> */}
      <title>{`Receipt — ${invoice.ticket.ticketCode}`}</title>
      <style>{RECEIPT_CSS}</style>

      <div className="receipt-page">
        <PrintButton />

        <div className="header">
          <div className="business">
            <h1>{settings.business_name ?? "Moonlight"}</h1>
            {settings.business_address && <p>{settings.business_address}</p>}
            {settings.business_phone && <p>{settings.business_phone}</p>}
            {settings.business_email && <p>{settings.business_email}</p>}
          </div>
          <div className="receipt-meta">
            <strong>
              RECEIPT
              {invoice.status === "PAID" && <span className="paid-badge">Paid</span>}
            </strong>
            <p>Ticket: {invoice.ticket.ticketCode}</p>
            <p>Invoice: {invoice.id.slice(-8).toUpperCase()}</p>
            {invoice.paidAt && <p>Date: {formatDate(invoice.paidAt)}</p>}
          </div>
        </div>

        <div className="customer-box">
          <h3>Customer</h3>
          <p style={{ fontWeight: 600 }}>{invoice.ticket.customer.name}</p>
          {invoice.ticket.customer.phone && <p style={{ fontSize: 12, color: "#555" }}>{invoice.ticket.customer.phone}</p>}
          {invoice.ticket.customer.email && <p style={{ fontSize: 12, color: "#555" }}>{invoice.ticket.customer.email}</p>}
          {invoice.ticket.device && (
            <p style={{ fontSize: 12, color: "#555", marginTop: 4 }}>
              Device: {[invoice.ticket.device.brand, invoice.ticket.device.model].filter(Boolean).join(" ") || invoice.ticket.device.type}
              {invoice.ticket.device.serialNumber && invoice.ticket.device.serialNumber !== "Not found" && (
                <> · S/N {invoice.ticket.device.serialNumber}</>
              )}
            </p>
          )}
        </div>

        <table>
          <thead>
            <tr>
              <th>Description</th>
              <th style={{ textAlign: "center" }}>Qty</th>
              <th style={{ textAlign: "right" }}>Unit Price</th>
              <th style={{ textAlign: "right" }}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {lineItems.map((li, i) => (
              <tr key={i}>
                <td>{li.description}</td>
                <td style={{ textAlign: "center" }}>{li.qty}</td>
                <td style={{ textAlign: "right" }}>{formatCurrency(li.unitPrice)}</td>
                <td style={{ textAlign: "right" }}>{formatCurrency(li.qty * li.unitPrice)}</td>
              </tr>
            ))}
            {invoice.laborCost > 0 && (
              <tr>
                <td>Labor</td>
                <td style={{ textAlign: "center" }}>1</td>
                <td style={{ textAlign: "right" }}>{formatCurrency(invoice.laborCost)}</td>
                <td style={{ textAlign: "right" }}>{formatCurrency(invoice.laborCost)}</td>
              </tr>
            )}
          </tbody>
        </table>

        <table className="totals">
          <tbody>
            <tr><td>Subtotal</td><td style={{ textAlign: "right" }}>{formatCurrency(invoice.subtotal)}</td></tr>
            {invoice.taxRate > 0 && (
              <tr><td>Tax ({invoice.taxRate}%)</td><td style={{ textAlign: "right" }}>{formatCurrency(invoice.taxAmount)}</td></tr>
            )}
            <tr className="total"><td>Total</td><td style={{ textAlign: "right" }}>{formatCurrency(invoice.total)}</td></tr>
            {invoice.amountPaid > 0 && (
              <tr><td style={{ color: "#16a34a" }}>Paid{invoice.paymentMethod ? ` (${invoice.paymentMethod})` : ""}</td><td style={{ textAlign: "right", color: "#16a34a" }}>{formatCurrency(invoice.amountPaid)}</td></tr>
            )}
            {invoice.amountPaid > 0 && invoice.amountPaid < invoice.total && (
              <tr><td style={{ fontWeight: 700 }}>Balance due</td><td style={{ textAlign: "right", fontWeight: 700 }}>{formatCurrency(invoice.total - invoice.amountPaid)}</td></tr>
            )}
          </tbody>
        </table>

        {invoice.notes && (
          <p style={{ marginTop: 16, fontSize: 12, color: "#555" }}>Notes: {invoice.notes}</p>
        )}

        {/* What was done and how long it's covered: the customer's proof if
            the repair fails. The warranty end is stamped when the ticket is
            closed; a receipt printed before pickup counts from pickup. */}
        {(invoice.ticket.resolution || invoice.ticket.warrantyDays > 0) && (
          <div className="service-box">
            {invoice.ticket.resolution && (
              <>
                <h3>Work performed</h3>
                <p style={{ whiteSpace: "pre-line" }}>{invoice.ticket.resolution}</p>
              </>
            )}
            {invoice.ticket.warrantyDays > 0 && (
              <>
                <h3>Warranty</h3>
                <p>
                  {invoice.ticket.warrantyDays}-day warranty on this repair
                  {invoice.ticket.warrantyExpiresAt
                    ? `, covered until ${formatDate(invoice.ticket.warrantyExpiresAt)}.`
                    : ", starting the day you pick up your device."}
                </p>
              </>
            )}
          </div>
        )}

        <p className="footer">Thank you for your business! — {settings.business_name ?? "Moonlight"}</p>
      </div>
    </div>
  )
}
