"use client"

import { useState, useMemo, useTransition } from "react"
import { CatalogCombobox, type CatalogOption } from "@/components/catalog-combobox"
import { computeInvoiceTotals } from "@/lib/money"
import { formatCurrency } from "@/lib/utils"

type Customer = { id: string; name: string; phone: string | null }
type CartLine = { partId: string; name: string; quantity: number; unitPrice: number; taxable: boolean }

const PAYMENT_METHODS = ["CASH", "CHECK", "SQUARE", "OTHER"]

export function PosClient({
  parts,
  customers,
  taxRate,
  action,
}: {
  parts: CatalogOption[]
  customers: Customer[]
  taxRate: number
  action: (fd: FormData) => Promise<{ error?: string } | void>
}) {
  const [cart, setCart] = useState<CartLine[]>([])
  const [selectedPartId, setSelectedPartId] = useState("")
  const [qty, setQty] = useState(1)
  const [customerMode, setCustomerMode] = useState<"anonymous" | "existing">("anonymous")
  const [customerId, setCustomerId] = useState("")
  const [customerSearch, setCustomerSearch] = useState("")
  const [guestName, setGuestName] = useState("")
  const [paymentMethod, setPaymentMethod] = useState("CASH")
  const [notes, setNotes] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const partsById = useMemo(() => new Map(parts.map((p) => [p.id, p])), [parts])

  const filteredCustomers = customers.filter(
    (c) => c.name.toLowerCase().includes(customerSearch.toLowerCase()) || (c.phone && c.phone.includes(customerSearch))
  )

  const totals = computeInvoiceTotals(
    cart.map((l) => ({ qty: l.quantity, unitPrice: l.unitPrice, taxable: l.taxable })),
    0,
    taxRate
  )

  function addToCart() {
    if (!selectedPartId || qty <= 0) return
    const part = partsById.get(selectedPartId)
    if (!part) return
    // taxable flag isn't on CatalogOption; default true (matches Part default) —
    // actual tax correctness is enforced server-side from the live Part record.
    setCart((prev) => {
      const existing = prev.find((l) => l.partId === selectedPartId)
      if (existing) {
        return prev.map((l) => (l.partId === selectedPartId ? { ...l, quantity: l.quantity + qty } : l))
      }
      return [...prev, { partId: selectedPartId, name: part.name, quantity: qty, unitPrice: part.sellPrice, taxable: true }]
    })
    setSelectedPartId("")
    setQty(1)
  }

  function removeFromCart(partId: string) {
    setCart((prev) => prev.filter((l) => l.partId !== partId))
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    if (cart.length === 0) { setError("Add at least one item"); return }
    const fd = new FormData()
    fd.set("itemCount", String(cart.length))
    cart.forEach((l, i) => {
      fd.set(`item_${i}_partId`, l.partId)
      fd.set(`item_${i}_quantity`, String(l.quantity))
    })
    if (customerMode === "existing" && customerId) fd.set("customerId", customerId)
    if (customerMode === "anonymous" && guestName.trim()) fd.set("guestName", guestName.trim())
    fd.set("paymentMethod", paymentMethod)
    if (notes.trim()) fd.set("notes", notes.trim())

    startTransition(async () => {
      const result = await action(fd)
      if (result?.error) setError(result.error)
    })
  }

  const inputCls =
    "w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Customer */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
        <h3 className="text-sm font-semibold text-zinc-300">Customer</h3>
        <div className="flex gap-2">
          <button type="button" onClick={() => setCustomerMode("anonymous")}
            className={`flex-1 py-2 text-sm rounded-lg border transition-colors ${
              customerMode === "anonymous" ? "border-violet-500 bg-violet-950/40 text-violet-300" : "border-zinc-700 text-zinc-400 hover:border-zinc-600"
            }`}>
            Walk-in (no account)
          </button>
          <button type="button" onClick={() => setCustomerMode("existing")}
            className={`flex-1 py-2 text-sm rounded-lg border transition-colors ${
              customerMode === "existing" ? "border-violet-500 bg-violet-950/40 text-violet-300" : "border-zinc-700 text-zinc-400 hover:border-zinc-600"
            }`}>
            Existing customer
          </button>
        </div>
        {customerMode === "anonymous" ? (
          <input
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            placeholder="Name (optional)"
            className={inputCls}
          />
        ) : (
          <div className="space-y-2">
            <input
              placeholder="Search by name or phone…"
              value={customerId ? (customers.find((c) => c.id === customerId)?.name ?? "") : customerSearch}
              onChange={(e) => { setCustomerId(""); setCustomerSearch(e.target.value) }}
              className={inputCls}
            />
            {!customerId && customerSearch && (
              <div className="max-h-40 overflow-y-auto space-y-1">
                {filteredCustomers.slice(0, 8).map((c) => (
                  <button key={c.id} type="button" onClick={() => { setCustomerId(c.id); setCustomerSearch("") }}
                    className="w-full text-left px-3 py-2 rounded-lg text-sm bg-zinc-800 text-zinc-300 hover:bg-zinc-700 transition-colors">
                    {c.name}
                    {c.phone && <span className="ml-2 text-xs opacity-60">{c.phone}</span>}
                  </button>
                ))}
                {filteredCustomers.length === 0 && <p className="text-xs text-zinc-600 px-1">No matches</p>}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Items */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
        <h3 className="text-sm font-semibold text-zinc-300">Items</h3>
        <div className="flex gap-2 items-start">
          <div className="flex-1">
            <CatalogCombobox items={parts} value={selectedPartId} onChange={setSelectedPartId} placeholder="Search parts & services…" />
          </div>
          <input
            type="number"
            min={1}
            value={qty}
            onChange={(e) => setQty(Math.max(1, parseInt(e.target.value) || 1))}
            className="w-16 px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm text-center focus:outline-none"
          />
          <button type="button" onClick={addToCart} disabled={!selectedPartId}
            className="px-4 py-1.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-sm font-medium rounded-lg transition-colors">
            Add
          </button>
        </div>

        {cart.length === 0 ? (
          <p className="text-xs text-zinc-600 italic">Cart is empty</p>
        ) : (
          <div className="space-y-2 pt-2 border-t border-zinc-800">
            {cart.map((line) => (
              <div key={line.partId} className="flex items-center justify-between text-sm">
                <span className="text-zinc-300">{line.name} ×{line.quantity}</span>
                <div className="flex items-center gap-3">
                  <span className="text-zinc-400">{formatCurrency(line.unitPrice * line.quantity)}</span>
                  <button type="button" onClick={() => removeFromCart(line.partId)} className="text-zinc-600 hover:text-red-400 text-xs">✕</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Payment */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
        <h3 className="text-sm font-semibold text-zinc-300">Payment</h3>
        <div className="flex gap-2 flex-wrap">
          {PAYMENT_METHODS.map((m) => (
            <button key={m} type="button" onClick={() => setPaymentMethod(m)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                paymentMethod === m ? "border-violet-500 bg-violet-950/40 text-violet-300" : "border-zinc-700 text-zinc-400 hover:border-zinc-600"
              }`}>
              {m}
            </button>
          ))}
        </div>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Notes (optional)"
          className={`${inputCls} resize-none`} />

        <div className="pt-2 border-t border-zinc-800 space-y-1 text-sm">
          <div className="flex justify-between text-zinc-400"><span>Subtotal</span><span>{formatCurrency(totals.subtotal)}</span></div>
          {taxRate > 0 && <div className="flex justify-between text-zinc-400"><span>Tax ({taxRate}%)</span><span>{formatCurrency(totals.taxAmount)}</span></div>}
          <div className="flex justify-between text-white font-semibold text-base pt-1"><span>Total</span><span>{formatCurrency(totals.total)}</span></div>
        </div>
      </div>

      {error && (
        <p className="text-sm text-red-400 bg-red-950/40 border border-red-800 rounded-lg px-3 py-2">{error}</p>
      )}

      <button type="submit" disabled={pending || cart.length === 0}
        className="w-full py-3 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors">
        {pending ? "Completing sale…" : `Complete sale — ${formatCurrency(totals.total)}`}
      </button>
    </form>
  )
}
