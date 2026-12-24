// One definition of what a ticket's quote means, shared by the ticket page,
// the customer's status page, the quote text/email and the invoice builder.
//
// The quote is the pre-tax price the customer agrees to. The ticket's parts &
// services lines itemize it; whatever the quote covers beyond those lines is
// labor. Previously the invoice builder put the whole quote in its Labor box
// on top of the lines, so a quote that matched its lines was charged twice.
export type QuoteLine = { qty: number; unitPrice: number; taxable: boolean }

export type QuoteBreakdown = {
  /** The agreed pre-tax amount: the stored quote, else the line total, else null. */
  quote: number | null
  linesSubtotal: number
  /** Quote beyond the itemized lines (0 when the lines cover it). Taxed, like invoice labor. */
  labor: number
  subtotal: number
  tax: number
  total: number
  /** The stored quote is below the lines, so the lines win and the price shown is higher. */
  quoteBelowLines: boolean
}

export const round2 = (n: number) => Math.round(n * 100) / 100

export function quoteBreakdown(lines: QuoteLine[], quoteAmount: number | null, taxRate: number): QuoteBreakdown {
  const linesSubtotal = round2(lines.reduce((s, l) => s + l.qty * l.unitPrice, 0))
  const taxableLines = lines.reduce((s, l) => s + (l.taxable ? l.qty * l.unitPrice : 0), 0)
  const quote = quoteAmount ?? (lines.length > 0 ? linesSubtotal : null)
  const labor = quote == null ? 0 : Math.max(0, round2(quote - linesSubtotal))
  const subtotal = round2(linesSubtotal + labor)
  const tax = round2(((taxableLines + labor) * taxRate) / 100)
  return {
    quote,
    linesSubtotal,
    labor,
    subtotal,
    tax,
    total: round2(subtotal + tax),
    quoteBelowLines: quoteAmount != null && quoteAmount < linesSubtotal,
  }
}
