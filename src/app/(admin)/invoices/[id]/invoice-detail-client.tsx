"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { formatCurrency, formatDateTime } from "@/lib/utils"
import { Segmented } from "@/components/segmented"
import type { RevisionSnapshot } from "@/lib/invoice-reissue"

type Revision = { revision: number; voidedAt: Date | null; voidedBy: string | null; reissuedAt: Date; reissuedBy: string | null; snapshot: RevisionSnapshot | null }

type LineItem = { description: string; qty: number; unitPrice: number }

type Payment = { id: string; amount: number; method: string; note: string | null; createdAt: Date }

type Invoice = {
  id: string
  ticketId: string
  lineItems: string
  laborCost: number
  subtotal: number
  taxRate: number
  taxAmount: number
  total: number
  amountPaid: number
  status: string
  paymentMethod: string | null
  squareLink: string | null
  squareOrderId: string | null
  notes: string | null
  createdAt: Date
  paidAt: Date | null
  payments: Payment[]
  ticket: {
    ticketCode: string
    customer: { id: string; name: string; phone: string | null; email: string | null }
    device: { type: string; brand: string | null; model: string | null } | null
  }
}

const STATUS_COLORS: Record<string, string> = {
  DRAFT: "bg-zinc-700 text-zinc-300",
  SENT: "bg-blue-900/60 text-blue-300",
  PARTIAL: "bg-amber-900/60 text-amber-300",
  PAID: "bg-emerald-900/60 text-emerald-300",
  VOID: "bg-zinc-800 text-zinc-500",
}

const PAYMENT_METHODS = ["CASH", "CHECK", "SQUARE", "OTHER"]

export function InvoiceDetailClient({
  invoice,
  hasSquare,
  squareLinkCents = null,
  businessName,
  onMarkSent,
  onMarkPaid,
  onVoid,
  onGenerateSquareLink,
  onRecordPayment,
  canReissue = false,
  revisions = [],
}: {
  invoice: Invoice
  hasSquare: boolean
  /** What the current link asks for; null if unknown (an older link). */
  squareLinkCents?: number | null
  businessName: string
  onMarkSent: () => Promise<{ success?: boolean }>
  onMarkPaid: (method: string) => Promise<{ success?: boolean }>
  onVoid: () => Promise<{ success?: boolean }>
  onGenerateSquareLink: () => Promise<{ success?: boolean; url?: string; amountCents?: number; linkOff?: boolean; error?: string }>
  onRecordPayment: (amount: number, method: string, note?: string) => Promise<{ success?: boolean; error?: string; amountPaid?: number; status?: string; balance?: number }>
  canReissue?: boolean
  revisions?: Revision[]
}) {
  const [status, setStatus] = useState(invoice.status)
  const [squareLink, setSquareLink] = useState(invoice.squareLink)
  const [linkCents, setLinkCents] = useState(squareLinkCents)
  const [paidAt, setPaidAt] = useState(invoice.paidAt)
  const [paymentMethod, setPaymentMethod] = useState(invoice.paymentMethod ?? "")
  const [showPaidModal, setShowPaidModal] = useState(false)
  const [selectedMethod, setSelectedMethod] = useState("CASH")
  const [squareError, setSquareError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [payments, setPayments] = useState<Payment[]>(invoice.payments)
  const [amountPaid, setAmountPaid] = useState(invoice.amountPaid)
  const [showPaymentForm, setShowPaymentForm] = useState(false)
  const [payAmount, setPayAmount] = useState("")
  const [payMethod, setPayMethod] = useState("CASH")
  const [payNote, setPayNote] = useState("")
  const [payError, setPayError] = useState<string | null>(null)

  const balance = Math.round((invoice.total - amountPaid) * 100) / 100

  const open = status !== "PAID" && status !== "VOID"
  const linkOutdated = !!squareLink && open && balance > 0 && linkCents !== Math.round(balance * 100)

  const lineItems: LineItem[] = JSON.parse(invoice.lineItems)

  function handleMarkSent() {
    startTransition(async () => {
      await onMarkSent()
      setStatus("SENT")
    })
  }

  function handleMarkPaid() {
    startTransition(async () => {
      await onMarkPaid(selectedMethod)
      if (balance > 0) {
        setPayments((prev) => [...prev, {
          id: `${Date.now()}`, amount: balance, method: selectedMethod, note: "Marked paid in full", createdAt: new Date(),
        }])
      }
      setStatus("PAID")
      setPaidAt(new Date())
      setPaymentMethod(selectedMethod)
      setAmountPaid(invoice.total)
      setShowPaidModal(false)
    })
  }

  function handleRecordPayment() {
    setPayError(null)
    const amt = parseFloat(payAmount)
    if (!amt || amt <= 0) { setPayError("Enter an amount greater than zero"); return }
    startTransition(async () => {
      const r = await onRecordPayment(amt, payMethod, payNote)
      if (r.error) { setPayError(r.error); return }
      setPayments((prev) => [...prev, {
        id: `${Date.now()}`, amount: amt, method: payMethod, note: payNote || null, createdAt: new Date(),
      }])
      if (r.amountPaid != null) setAmountPaid(r.amountPaid)
      if (r.status) setStatus(r.status)
      if (r.status === "PAID") setPaidAt(new Date())
      setShowPaymentForm(false); setPayAmount(""); setPayNote("")
    })
  }

  function handleVoid() {
    if (!confirm("Void this invoice?")) return
    startTransition(async () => {
      await onVoid()
      setStatus("VOID")
    })
  }

  function handleGenerateSquareLink() {
    setSquareError(null)
    startTransition(async () => {
      const result = await onGenerateSquareLink()
      if (result.url) {
        setSquareLink(result.url)
        setLinkCents(result.amountCents ?? null)
      } else {
        if (result.linkOff) setSquareLink(null)
        setSquareError(result.error ?? "Failed")
      }
    })
  }

  const device = invoice.ticket.device
  const deviceLabel = device
    ? [device.brand, device.model].filter(Boolean).join(" ") || device.type
    : null

  return (
    <div className="space-y-6 max-w-2xl">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <Link href="/invoices" className="text-zinc-500 hover:text-zinc-300 text-sm">← Invoices</Link>
            <span className="text-zinc-700">/</span>
            <Link href={`/tickets/${invoice.ticketId}`} className="text-zinc-500 hover:text-zinc-300 text-sm font-mono">
              {invoice.ticket.ticketCode}
            </Link>
          </div>
          <h1 className="text-xl font-bold text-white">Invoice</h1>
          <p className="text-sm text-zinc-500 mt-1">
            <Link href={`/customers/${invoice.ticket.customer.id}`} className="hover:text-zinc-300">
              {invoice.ticket.customer.name}
            </Link>
            {deviceLabel && <> · {deviceLabel}</>}
            {paidAt && <> · Paid {formatDateTime(paidAt)}</>}
          </p>
        </div>
        <span className={`text-xs px-3 py-1 rounded-full font-medium ${STATUS_COLORS[status] ?? ""}`}>
          {status}
        </span>
      </div>

      {/* Invoice table */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
          <div>
            <p className="font-semibold text-white">{businessName}</p>
            <p className="text-xs text-zinc-500">{formatDateTime(invoice.createdAt)}</p>
          </div>
          <div className="text-right">
            <p className="text-sm text-zinc-400">{invoice.ticket.customer.name}</p>
            {invoice.ticket.customer.phone && (
              <p className="text-xs text-zinc-500">{invoice.ticket.customer.phone}</p>
            )}
          </div>
        </div>

        <div className="divide-y divide-zinc-800/60">
          {lineItems.map((li, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="flex-1 text-zinc-300">{li.description}</span>
              <span className="text-zinc-500 w-8 text-center">×{li.qty}</span>
              <span className="text-zinc-400 w-20 text-right">{formatCurrency(li.unitPrice)}</span>
              <span className="text-zinc-300 w-20 text-right font-medium">{formatCurrency(li.qty * li.unitPrice)}</span>
            </div>
          ))}

          {invoice.laborCost > 0 && (
            <div className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="flex-1 text-zinc-300">Labor</span>
              <span className="text-zinc-300 font-medium">{formatCurrency(invoice.laborCost)}</span>
            </div>
          )}
        </div>

        <div className="px-4 py-3 border-t border-zinc-800 space-y-1.5">
          <div className="flex justify-between text-sm">
            <span className="text-zinc-400">Subtotal</span>
            <span className="text-zinc-300">{formatCurrency(invoice.subtotal)}</span>
          </div>
          {invoice.taxAmount > 0 && (
            <div className="flex justify-between text-sm">
              <span className="text-zinc-400">Tax ({invoice.taxRate}%)</span>
              <span className="text-zinc-300">{formatCurrency(invoice.taxAmount)}</span>
            </div>
          )}
          <div className="flex justify-between text-base font-bold border-t border-zinc-700 pt-2">
            <span className="text-white">Total</span>
            <span className="text-white">{formatCurrency(invoice.total)}</span>
          </div>
          {amountPaid > 0 && (
            <div className="flex justify-between text-sm">
              <span className="text-zinc-400">Paid</span>
              <span className="text-emerald-400">−{formatCurrency(amountPaid)}</span>
            </div>
          )}
          {balance > 0 && amountPaid > 0 && (
            <div className="flex justify-between text-sm font-semibold">
              <span className="text-amber-300">Balance due</span>
              <span className="text-amber-300">{formatCurrency(balance)}</span>
            </div>
          )}
          {paymentMethod && status === "PAID" && (
            <div className="text-xs text-zinc-500 text-right">Paid via {paymentMethod}</div>
          )}
        </div>

        {invoice.notes && (
          <div className="px-4 py-3 border-t border-zinc-800">
            <p className="text-xs text-zinc-500">{invoice.notes}</p>
          </div>
        )}
      </div>

      {status === "VOID" && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-zinc-400">This invoice is void. {canReissue ? "Reissue it to bill the ticket again; this version is kept." : "A manager can reissue it."}</p>
          {canReissue && (
            <Link href={`/invoices/new?ticketId=${invoice.ticketId}`}
              className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium rounded-lg transition-colors">
              Reissue invoice
            </Link>
          )}
        </div>
      )}

      {revisions.length > 0 && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2" data-testid="invoice-revisions">
          <h3 className="text-sm font-semibold text-zinc-300">Revised {revisions.length === 1 ? "once" : `${revisions.length} times`}</h3>
          {revisions.map((r) => (
            <details key={r.revision} className="text-sm">
              <summary className="cursor-pointer text-zinc-400 hover:text-zinc-200">
                Version {r.revision}{r.snapshot ? ` · ${formatCurrency(r.snapshot.total)}` : ""} · voided{r.voidedAt ? ` ${formatDateTime(r.voidedAt)}` : ""}{r.voidedBy ? ` by ${r.voidedBy}` : ""} · reissued {formatDateTime(r.reissuedAt)}{r.reissuedBy ? ` by ${r.reissuedBy}` : ""} — view original
              </summary>
              {r.snapshot ? (
                <div className="mt-2 ml-3 space-y-1 text-xs text-zinc-400">
                  {r.snapshot.lineItems.map((li, i) => (
                    <div key={i} className="flex gap-2"><span className="flex-1">{li.description} ×{li.qty}</span><span>{formatCurrency(li.qty * li.unitPrice)}</span></div>
                  ))}
                  {r.snapshot.laborCost > 0 && <div className="flex gap-2"><span className="flex-1">Labor</span><span>{formatCurrency(r.snapshot.laborCost)}</span></div>}
                  <div className="flex gap-2"><span className="flex-1">Tax ({r.snapshot.taxRate}%)</span><span>{formatCurrency(r.snapshot.taxAmount)}</span></div>
                  <div className="flex gap-2 font-semibold text-zinc-300"><span className="flex-1">Total</span><span>{formatCurrency(r.snapshot.total)}</span></div>
                  {r.snapshot.payments.map((p, i) => (
                    <div key={i} className="flex gap-2"><span className="flex-1">Payment · {p.method}{p.note ? ` · ${p.note}` : ""}</span><span>{formatCurrency(p.amount)}</span></div>
                  ))}
                </div>
              ) : (
                <p className="mt-2 ml-3 text-xs text-zinc-500">Details unavailable.</p>
              )}
            </details>
          ))}
        </div>
      )}

      {/* Actions */}
      {status !== "VOID" && status !== "PAID" && (
        <div className="flex flex-wrap gap-2">
          {status === "DRAFT" && (
            <button
              onClick={handleMarkSent}
              disabled={pending}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-600 text-white text-sm font-medium rounded-lg transition-colors"
            >
              Mark as Sent
            </button>
          )}

          <button
            onClick={() => { setShowPaymentForm(!showPaymentForm); setPayError(null); setPayAmount(balance > 0 ? String(balance) : "") }}
            disabled={pending}
            className="px-4 py-2 bg-amber-700 hover:bg-amber-600 text-white text-sm font-medium rounded-lg transition-colors"
          >
            Record payment
          </button>

          <button
            onClick={() => setShowPaidModal(true)}
            disabled={pending}
            className="px-4 py-2 bg-emerald-700 hover:bg-emerald-600 text-white text-sm font-medium rounded-lg transition-colors"
          >
            Mark Paid
          </button>

          {hasSquare && !squareLink && (
            <button
              onClick={handleGenerateSquareLink}
              disabled={pending}
              className="px-4 py-2 bg-zinc-700 hover:bg-zinc-600 text-white text-sm font-medium rounded-lg transition-colors"
            >
              {pending ? "Generating…" : "Generate Square Link"}
            </button>
          )}

          <button
            onClick={handleVoid}
            disabled={pending}
            className="px-4 py-2 bg-zinc-800 hover:bg-red-900/40 hover:text-red-300 text-zinc-400 text-sm rounded-lg transition-colors"
          >
            Void
          </button>
        </div>
      )}

      {squareError && (
        <p className="text-sm text-red-400">{squareError}</p>
      )}

      {/* Record-payment form */}
      {showPaymentForm && status !== "VOID" && status !== "PAID" && (
        <div className="bg-zinc-900 border border-amber-800/40 rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-semibold text-zinc-200">Record a payment</h3>
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="block text-xs text-zinc-400 mb-1">Amount</label>
              <input
                type="number" step="0.01" min="0" value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                placeholder={balance > 0 ? balance.toFixed(2) : "0.00"}
                className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
            <div className="flex-1">
              <label className="block text-xs text-zinc-400 mb-1">Method</label>
              <Segmented
                value={payMethod}
                onChange={setPayMethod}
                options={PAYMENT_METHODS.map((m) => ({ value: m, label: m }))}
              />
            </div>
          </div>
          <input
            type="text" value={payNote} onChange={(e) => setPayNote(e.target.value)}
            placeholder="Note (e.g. Deposit on parts)"
            className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
          {payError && <p className="text-xs text-red-400">{payError}</p>}
          <div className="flex gap-2">
            <button onClick={handleRecordPayment} disabled={pending}
              className="px-4 py-2 bg-amber-700 hover:bg-amber-600 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors">
              {pending ? "Saving…" : "Save payment"}
            </button>
            <button onClick={() => { setShowPaymentForm(false); setPayError(null) }}
              className="px-4 py-2 bg-zinc-800 text-zinc-400 text-sm rounded-lg">Cancel</button>
          </div>
        </div>
      )}

      {/* Payment history */}
      {payments.length > 0 && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2">
          <h3 className="text-sm font-semibold text-zinc-300">Payment history</h3>
          {payments.map((p) => (
            <div key={p.id} className="flex items-center justify-between text-sm">
              <div>
                <span className="text-zinc-300">{formatCurrency(p.amount)}</span>
                <span className="ml-2 text-zinc-500 text-xs">{p.method}{p.note ? ` · ${p.note}` : ""}</span>
              </div>
              <span className="text-zinc-600 text-xs">{formatDateTime(p.createdAt)}</span>
            </div>
          ))}
        </div>
      )}

      <a
        href={`/receipt/${invoice.id}`}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-sm rounded-lg transition-colors"
      >
        Print receipt →
      </a>

      {squareLink && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400 mb-1 font-medium">Square Payment Link</p>
          <a
            href={squareLink}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-violet-400 hover:text-violet-300 break-all"
          >
            {squareLink}
          </a>
          {linkOutdated ? (
            <div className="mt-2 space-y-2">
              <p className="text-xs text-amber-300">
                {linkCents != null
                  ? `This link asks for ${formatCurrency(linkCents / 100)}, but ${formatCurrency(balance)} is owed.`
                  : `This link may not ask for the ${formatCurrency(balance)} still owed.`}
              </p>
              {hasSquare && (
                <button
                  onClick={handleGenerateSquareLink}
                  disabled={pending}
                  className="px-3 py-1.5 bg-zinc-700 hover:bg-zinc-600 disabled:opacity-50 text-white text-xs font-medium rounded-lg transition-colors"
                >
                  {pending ? "Making a new link…" : `Make a new link for ${formatCurrency(balance)}`}
                </button>
              )}
            </div>
          ) : (
            <p className="text-xs text-zinc-600 mt-1">Send this link to the customer to pay online</p>
          )}
        </div>
      )}

      {/* Mark Paid modal */}
      {showPaidModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 w-80">
            <h3 className="text-sm font-semibold text-zinc-200 mb-4">Mark as Paid</h3>
            <div className="grid grid-cols-2 gap-2 mb-4">
              {PAYMENT_METHODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSelectedMethod(m)}
                  className={`py-2 text-sm rounded-lg border transition-colors ${
                    selectedMethod === m
                      ? "border-violet-500 bg-violet-950/40 text-violet-300"
                      : "border-zinc-700 text-zinc-400 hover:border-zinc-600"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setShowPaidModal(false)}
                className="flex-1 py-2 bg-zinc-800 text-zinc-400 text-sm rounded-lg"
              >
                Cancel
              </button>
              <button
                onClick={handleMarkPaid}
                disabled={pending}
                className="flex-1 py-2 bg-emerald-700 hover:bg-emerald-600 text-white text-sm font-medium rounded-lg transition-colors"
              >
                Confirm Paid
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
