"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { formatCurrency, formatDateTime } from "@/lib/utils"
import { depositRemaining } from "@/lib/deposits"

export type DepositRow = {
  id: string
  amount: number
  method: string
  note: string | null
  takenBy: string | null
  createdAt: Date
  appliedAmount: number
  refundedAmount: number
}

const METHOD_LABELS: Record<string, string> = { CASH: "Cash", CHECK: "Check", OTHER: "Other", SQUARE: "Square" }

export function DepositsCard({
  deposits, hasInvoice, invoicePaid, invoiceVoid = false, isClosed, addDeposit, refundDeposit, applyDeposits,
}: {
  deposits: DepositRow[]
  hasInvoice: boolean
  invoicePaid: boolean
  /** The ticket's invoice was voided: deposit money went back, to refund or to apply again when the invoice is reissued. */
  invoiceVoid?: boolean
  isClosed: boolean
  addDeposit: (amount: string, method: string, note: string) => Promise<{ success?: boolean; error?: string }>
  refundDeposit: (depositId: string) => Promise<{ success?: boolean; error?: string }>
  applyDeposits: () => Promise<{ success?: boolean; error?: string; applied?: number }>
}) {
  const [showForm, setShowForm] = useState(false)
  const [amount, setAmount] = useState("")
  const [method, setMethod] = useState("CASH")
  const [note, setNote] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const router = useRouter()

  const open = deposits.reduce((s, d) => s + depositRemaining(d), 0)
  const canTake = !hasInvoice && !invoiceVoid && !isClosed
  if (deposits.length === 0 && !canTake) return null

  function run(fn: () => Promise<{ error?: string }>, after?: () => void) {
    setError(null)
    startTransition(async () => {
      const r = await fn()
      if (r.error) { setError(r.error); return }
      after?.()
      router.refresh()
    })
  }

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2" data-testid="deposits-card">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-zinc-300">Deposits</h3>
        {canTake && !showForm && (
          <button onClick={() => setShowForm(true)} className="text-xs text-violet-400 hover:text-violet-300">+ Take deposit</button>
        )}
      </div>

      {showForm && (
        <div className="space-y-2 border-t border-zinc-800 pt-2">
          <div className="flex gap-2 items-center">
            <span className="text-zinc-500 text-sm">$</span>
            <input aria-label="Deposit amount" type="number" step="0.01" min="0" value={amount} autoFocus
              onChange={(e) => setAmount(e.target.value)} placeholder="Amount"
              className="w-24 px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded text-white text-sm text-right focus:outline-none" />
            <select aria-label="Deposit method" value={method} onChange={(e) => setMethod(e.target.value)}
              className="flex-1 px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded text-white text-sm focus:outline-none">
              <option value="CASH">Cash</option>
              <option value="CHECK">Check</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
          <input aria-label="Deposit note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200}
            placeholder="Note (e.g. SSD paid up front, check #)"
            className="w-full px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded text-white text-sm focus:outline-none" />
          <div className="flex gap-2">
            <button disabled={pending || amount === ""}
              onClick={() => run(() => addDeposit(amount, method, note), () => { setShowForm(false); setAmount(""); setNote("") })}
              className="flex-1 py-1.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs rounded-lg">Save deposit</button>
            <button onClick={() => { setShowForm(false); setError(null) }} className="px-2 py-1.5 bg-zinc-800 text-zinc-400 text-xs rounded-lg">✕</button>
          </div>
          <p className="text-xs text-zinc-500">Card deposits aren&apos;t taken here yet. Use the invoice&apos;s Square link once Square is set up.</p>
        </div>
      )}

      {deposits.length === 0 && !showForm && <p className="text-xs text-zinc-600 italic">No deposit taken</p>}

      {deposits.map((d) => {
        const left = depositRemaining(d)
        return (
          <div key={d.id} className="text-sm border-t border-zinc-800 pt-2 first:border-0 first:pt-0">
            <div className="flex justify-between items-center">
              <span className="text-zinc-300">{formatCurrency(d.amount)} <span className="text-zinc-500 text-xs">{METHOD_LABELS[d.method] ?? d.method}</span></span>
              <Link href={`/deposit-receipt/${d.id}`} target="_blank" className="text-xs text-violet-400 hover:text-violet-300">Receipt</Link>
            </div>
            <p className="text-xs text-zinc-500">
              {formatDateTime(d.createdAt)}{d.takenBy ? ` · ${d.takenBy}` : ""}{d.note ? ` · ${d.note}` : ""}
            </p>
            {d.appliedAmount > 0 && <p className="text-xs text-emerald-400">{formatCurrency(d.appliedAmount)} applied to invoice</p>}
            {d.refundedAmount > 0 && <p className="text-xs text-zinc-400">{formatCurrency(d.refundedAmount)} refunded</p>}
            {left > 0 && (hasInvoice ? invoicePaid : isClosed || invoiceVoid) && (
              <div className="flex items-center justify-between mt-1">
                <span className="text-xs text-amber-400">Refund due: {formatCurrency(left)}</span>
                <button disabled={pending}
                  onClick={() => { if (confirm(`Record that ${formatCurrency(left)} was handed back to the customer?`)) run(() => refundDeposit(d.id)) }}
                  className="text-xs text-violet-400 hover:text-violet-300 disabled:opacity-40">Record refund</button>
              </div>
            )}
          </div>
        )
      })}

      {open > 0 && invoiceVoid && (
        <p className="text-xs text-zinc-500 border-t border-zinc-800 pt-2">
          The invoice was voided, so {formatCurrency(open)} is back on the deposits. Reissue the invoice to apply it again, or record the refund when it&apos;s handed back.
        </p>
      )}
      {open > 0 && !hasInvoice && !invoiceVoid && (
        <p className="text-xs text-zinc-500 border-t border-zinc-800 pt-2">
          {formatCurrency(open)} will be applied when the invoice is created.
        </p>
      )}
      {open > 0 && hasInvoice && !invoicePaid && (
        <button disabled={pending} onClick={() => run(applyDeposits)}
          className="w-full py-1.5 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-300 text-xs rounded-lg">
          Apply {formatCurrency(open)} to invoice
        </button>
      )}
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  )
}
