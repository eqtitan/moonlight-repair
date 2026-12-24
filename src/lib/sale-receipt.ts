import { formatCurrency } from "@/lib/utils"
import { escapeHtml, greeting } from "@/lib/html"

export type ReceiptLine = { name: string; quantity: number; unitPrice: number }

export type ReceiptSale = {
  id: string
  subtotal: number
  taxRate: number
  taxAmount: number
  total: number
  paymentMethod: string
  items: ReceiptLine[]
}

/** Build the SMS body for a retail-sale receipt (summary only, no link). */
export function buildSaleReceiptSms(businessName: string, sale: ReceiptSale): string {
  return `Thanks for your purchase at ${businessName}! Total: ${formatCurrency(sale.total)} (${sale.paymentMethod}). Sale #${sale.id.slice(-8).toUpperCase()}.`
}

/** Build the email subject + HTML body for a retail-sale receipt. */
export function buildSaleReceiptEmail(businessName: string, sale: ReceiptSale, customerName: string | null = null): { subject: string; body: string } {
  const rows = sale.items
    .map(
      (item) =>
        `<tr><td>${escapeHtml(item.name)} &times;${item.quantity}</td><td style="text-align:right">${formatCurrency(item.unitPrice * item.quantity)}</td></tr>`
    )
    .join("")

  const taxRow =
    sale.taxRate > 0
      ? `<tr><td>Tax (${sale.taxRate}%)</td><td style="text-align:right">${formatCurrency(sale.taxAmount)}</td></tr>`
      : ""

  return {
    subject: `Your receipt from ${businessName} — #${sale.id.slice(-8).toUpperCase()}`,
    body: `${greeting(customerName)}<p>Thanks for your purchase at <strong>${escapeHtml(businessName)}</strong>! Here's your receipt:</p><table cellpadding="4"><tbody>${rows}<tr><td>Subtotal</td><td style="text-align:right">${formatCurrency(sale.subtotal)}</td></tr>${taxRow}<tr><td><strong>Total</strong></td><td style="text-align:right"><strong>${formatCurrency(sale.total)}</strong></td></tr></tbody></table><p>Paid via ${escapeHtml(sale.paymentMethod)}.</p><p>Thank you for your business!</p>`,
  }
}
