import { prisma } from "@/lib/prisma"
import { notFound } from "next/navigation"
import { getSettings } from "@/lib/settings"
import { formatCurrency, formatDateTime } from "@/lib/utils"
import { PrintButton } from "@/app/receipt/[id]/print-button"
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
  .receipt-page .void-badge { display: inline-block; background: #dc2626; color: #fff; font-size: 12px; font-weight: 700; padding: 2px 10px; border-radius: 999px; text-transform: uppercase; letter-spacing: 0.05em; margin-left: 8px; vertical-align: middle; }
  .receipt-page .footer { margin-top: 40px; padding-top: 16px; border-top: 1px solid #e0e0e0; font-size: 11px; color: #888; text-align: center; }
  @media print {
    .receipt-page { padding: 20px; }
    .no-print { display: none; }
  }
`

export default async function SalesReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser()
  const { id } = await params
  const sale = await prisma.retailSale.findUnique({
    where: { id },
    include: { customer: true, items: { include: { part: true } } },
  })
  if (!sale) notFound()

  const settings = await getSettings(["business_name", "business_phone", "business_email", "business_address"])

  return (
    <div className="receipt-screen">
      {/* React 19 hoists <style>/<title> to <head> */}
      <title>{`Receipt — Sale ${sale.id.slice(-8).toUpperCase()}`}</title>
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
              {sale.status === "VOID" && <span className="void-badge">Void</span>}
            </strong>
            <p>Sale: {sale.id.slice(-8).toUpperCase()}</p>
            <p>Date: {formatDateTime(sale.createdAt)}</p>
          </div>
        </div>

        <div className="customer-box">
          <h3>Customer</h3>
          <p style={{ fontWeight: 600 }}>{sale.customer?.name ?? sale.guestName ?? "Walk-in customer"}</p>
          {sale.customer?.phone && <p style={{ fontSize: 12, color: "#555" }}>{sale.customer.phone}</p>}
          {sale.customer?.email && <p style={{ fontSize: 12, color: "#555" }}>{sale.customer.email}</p>}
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
            {sale.items.map((item) => (
              <tr key={item.id}>
                <td>{item.part.name}</td>
                <td style={{ textAlign: "center" }}>{item.quantity}</td>
                <td style={{ textAlign: "right" }}>{formatCurrency(item.unitPrice)}</td>
                <td style={{ textAlign: "right" }}>{formatCurrency(item.unitPrice * item.quantity)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <table className="totals">
          <tbody>
            <tr><td>Subtotal</td><td style={{ textAlign: "right" }}>{formatCurrency(sale.subtotal)}</td></tr>
            {sale.taxRate > 0 && (
              <tr><td>Tax ({sale.taxRate}%)</td><td style={{ textAlign: "right" }}>{formatCurrency(sale.taxAmount)}</td></tr>
            )}
            <tr className="total"><td>Total</td><td style={{ textAlign: "right" }}>{formatCurrency(sale.total)}</td></tr>
            <tr><td style={{ color: "#16a34a" }}>Paid ({sale.paymentMethod})</td><td style={{ textAlign: "right", color: "#16a34a" }}>{formatCurrency(sale.total)}</td></tr>
          </tbody>
        </table>

        {sale.notes && (
          <p style={{ marginTop: 16, fontSize: 12, color: "#555" }}>Notes: {sale.notes}</p>
        )}

        <p className="footer">Thank you for your business! — {settings.business_name ?? "Moonlight"}</p>
      </div>
    </div>
  )
}
