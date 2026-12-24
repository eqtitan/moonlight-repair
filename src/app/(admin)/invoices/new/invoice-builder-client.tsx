"use client"

import { useState, useTransition } from "react"
import { formatCurrency } from "@/lib/utils"
import { quoteBreakdown } from "@/lib/quote"

type TicketPart = {
  id: string
  quantity: number
  unitPriceAtSale: number
  part: { name: string; taxable: boolean }
}

type Ticket = {
  id: string
  ticketCode: string
  quoteAmount: number | null
  customer: { name: string }
  parts: TicketPart[]
}

type ExtraLine = { description: string; qty: number; unitPrice: number }

export function InvoiceBuilderClient({
  ticket,
  defaultTaxRate,
  action,
  openDeposits = 0,
  reissue,
}: {
  ticket: Ticket
  defaultTaxRate: number
  openDeposits?: number
  /** Set when rebuilding a voided invoice: starts from its labor, tax, extra lines and notes. */
  reissue?: { laborCost: number; taxRate: number; extras: ExtraLine[]; keptPayments: number; notes: string | null }
  action: (fd: FormData) => Promise<{ error?: string } | void>
}) {
  // Labor starts at whatever the quote covers beyond the ticket's own lines, so
  // a quote that matches its lines isn't charged twice (it used to start at the
  // whole quote, on top of the lines).
  const [laborCost, setLaborCost] = useState(() =>
    reissue ? reissue.laborCost : quoteBreakdown(
      ticket.parts.map((tp) => ({ qty: tp.quantity, unitPrice: tp.unitPriceAtSale, taxable: tp.part.taxable })),
      ticket.quoteAmount,
      defaultTaxRate,
    ).labor,
  )
  const [taxRate, setTaxRate] = useState(reissue ? reissue.taxRate : defaultTaxRate)
  const [extras, setExtras] = useState<ExtraLine[]>(reissue?.extras ?? [])
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const partLines = ticket.parts.map((tp) => ({
    description: tp.part.name,
    qty: tp.quantity,
    unitPrice: tp.unitPriceAtSale,
    taxable: tp.part.taxable,
  }))

  const allLines = [...partLines, ...extras.map((e) => ({ ...e, taxable: true }))]
  const subtotal = allLines.reduce((s, l) => s + l.qty * l.unitPrice, 0) + laborCost
  // Labor and any line marked taxable are taxed; non-taxable parts are excluded.
  const taxableBase = allLines.reduce((s, l) => s + (l.taxable ? l.qty * l.unitPrice : 0), 0) + laborCost
  const taxAmount = taxableBase * (taxRate / 100)
  const total = subtotal + taxAmount
  const kept = reissue?.keptPayments ?? 0

  function addExtra() {
    setExtras((prev) => [...prev, { description: "", qty: 1, unitPrice: 0 }])
  }

  function updateExtra(i: number, field: keyof ExtraLine, value: string | number) {
    setExtras((prev) => prev.map((e, j) => (j === i ? { ...e, [field]: value } : e)))
  }

  function removeExtra(i: number) {
    setExtras((prev) => prev.filter((_, j) => j !== i))
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      const result = await action(fd)
      if (result?.error) setError(result.error)
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <input type="hidden" name="ticketId" value={ticket.id} />
      <input type="hidden" name="extraLineCount" value={extras.length} />
      {extras.map((e, i) => (
        <div key={i}>
          <input type="hidden" name={`extra_desc_${i}`} value={e.description} />
          <input type="hidden" name={`extra_qty_${i}`} value={e.qty} />
          <input type="hidden" name={`extra_price_${i}`} value={e.unitPrice} />
        </div>
      ))}

      {/* Parts from ticket */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-zinc-300">Line Items</h3>
          <button
            type="button"
            onClick={addExtra}
            className="text-xs text-violet-400 hover:text-violet-300"
          >
            + Add line
          </button>
        </div>

        <div className="divide-y divide-zinc-800/60">
          {/* Parts */}
          {partLines.map((line, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="flex-1 text-zinc-300">
                {line.description}
                {!line.taxable && <span className="ml-2 text-xs text-zinc-600">(no tax)</span>}
              </span>
              <span className="text-zinc-400 w-8 text-center">×{line.qty}</span>
              <span className="text-zinc-300 w-20 text-right">{formatCurrency(line.unitPrice)}</span>
              <span className="text-zinc-400 w-20 text-right">{formatCurrency(line.qty * line.unitPrice)}</span>
            </div>
          ))}

          {/* Labor */}
          <div className="flex items-center gap-3 px-4 py-2.5 text-sm">
            <span className="flex-1 text-zinc-300">Labor</span>
            <input
              name="laborCost"
              type="number"
              step="0.01"
              min="0"
              value={laborCost}
              onChange={(e) => setLaborCost(parseFloat(e.target.value) || 0)}
              className="w-24 px-2 py-1 bg-zinc-800 border border-zinc-700 rounded text-white text-sm text-right focus:outline-none"
            />
          </div>

          {/* Extras */}
          {extras.map((e, i) => (
            <div key={i} className="flex items-center gap-2 px-4 py-2 text-sm">
              <input
                placeholder="Description"
                value={e.description}
                onChange={(ev) => updateExtra(i, "description", ev.target.value)}
                className="flex-1 px-2 py-1 bg-zinc-800 border border-zinc-700 rounded text-white text-sm focus:outline-none"
              />
              <input
                type="number"
                min="1"
                value={e.qty}
                onChange={(ev) => updateExtra(i, "qty", parseFloat(ev.target.value) || 1)}
                className="w-12 px-2 py-1 bg-zinc-800 border border-zinc-700 rounded text-white text-sm text-center focus:outline-none"
              />
              <input
                type="number"
                step="0.01"
                min="0"
                value={e.unitPrice}
                onChange={(ev) => updateExtra(i, "unitPrice", parseFloat(ev.target.value) || 0)}
                className="w-20 px-2 py-1 bg-zinc-800 border border-zinc-700 rounded text-white text-sm text-right focus:outline-none"
              />
              <button
                type="button"
                onClick={() => removeExtra(i)}
                className="text-zinc-600 hover:text-red-400 text-xs"
              >
                ×
              </button>
            </div>
          ))}
        </div>

        {/* Totals */}
        <div className="px-4 py-3 border-t border-zinc-800 space-y-1.5">
          <div className="flex items-center justify-between text-sm">
            <span className="text-zinc-400">Subtotal</span>
            <span className="text-zinc-300">{formatCurrency(subtotal)}</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <div className="flex items-center gap-2">
              <span className="text-zinc-400">Tax</span>
              <input
                name="taxRate"
                type="number"
                step="0.001"
                min="0"
                max="100"
                value={taxRate}
                onChange={(e) => setTaxRate(parseFloat(e.target.value) || 0)}
                className="w-16 px-2 py-0.5 bg-zinc-800 border border-zinc-700 rounded text-white text-xs text-right focus:outline-none"
              />
              <span className="text-zinc-500 text-xs">%</span>
            </div>
            <span className="text-zinc-300">{formatCurrency(taxAmount)}</span>
          </div>
          <div className="flex items-center justify-between text-base font-bold">
            <span className="text-white">Total</span>
            <span className="text-white">{formatCurrency(total)}</span>
          </div>
          {(openDeposits > 0 || kept > 0) && (
            <>
              {kept > 0 && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-zinc-400">Already paid on the voided invoice</span>
                  <span className="text-emerald-400">−{formatCurrency(Math.min(kept, total))}</span>
                </div>
              )}
              {openDeposits > 0 && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-zinc-400">Deposits applied</span>
                  <span className="text-emerald-400">−{formatCurrency(Math.min(openDeposits, Math.max(0, total - kept)))}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-sm font-semibold">
                <span className="text-zinc-300">Balance due</span>
                <span className="text-zinc-300">{formatCurrency(Math.max(0, total - kept - openDeposits))}</span>
              </div>
              {kept > total && (
                <p className="text-xs text-amber-400">Payments already taken are {formatCurrency(kept - total)} more than this invoice. Refund the difference.</p>
              )}
              {openDeposits > Math.max(0, total - kept) && (
                <p className="text-xs text-amber-400">The deposits are more than this invoice. The extra {formatCurrency(openDeposits - Math.max(0, total - kept))} shows as a refund due on the ticket.</p>
              )}
            </>
          )}
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-zinc-400 mb-1">Notes</label>
        <textarea
          name="notes"
          defaultValue={reissue?.notes ?? undefined}
          rows={2}
          className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 resize-none"
        />
      </div>

      {error && (
        <p className="text-sm text-red-400 bg-red-950/40 border border-red-800 rounded-lg px-3 py-2">{error}</p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="w-full py-2.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"
      >
        {reissue ? (pending ? "Reissuing…" : "Reissue Invoice") : (pending ? "Creating…" : "Create Invoice")}
      </button>
    </form>
  )
}
