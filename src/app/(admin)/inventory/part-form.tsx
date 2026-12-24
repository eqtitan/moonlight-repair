"use client"

import { useTransition, useState } from "react"

type PartData = {
  kind?: string
  name?: string
  sku?: string | null
  description?: string | null
  sellPrice?: number
  taxable?: boolean
  active?: boolean
  rateType?: string | null
  quantityOnHand?: number
  costPrice?: number
  lowStockThreshold?: number
  onOrderQty?: number
  reorderUrl?: string | null
}

export function PartForm({
  action,
  defaultValues,
}: {
  action: (fd: FormData) => Promise<{ error?: string } | void>
  defaultValues?: PartData
}) {
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [pending, startTransition] = useTransition()
  const [kind, setKind] = useState(defaultValues?.kind ?? "PART")
  const [rateType, setRateType] = useState(defaultValues?.rateType ?? "FLAT")
  const isService = kind === "SERVICE"

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      const result = await action(fd)
      if (result?.error) {
        setError(result.error)
      } else {
        setSaved(true)
        setTimeout(() => setSaved(false), 2000)
      }
    })
  }

  const inputCls =
    "w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Type toggle */}
      <input type="hidden" name="kind" value={kind} />
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setKind("PART")}
          className={`flex-1 py-2 text-sm rounded-lg border transition-colors ${
            !isService ? "border-violet-500 bg-violet-950/40 text-violet-300" : "border-zinc-700 text-zinc-400 hover:border-zinc-600"
          }`}
        >
          Physical part
        </button>
        <button
          type="button"
          onClick={() => setKind("SERVICE")}
          className={`flex-1 py-2 text-sm rounded-lg border transition-colors ${
            isService ? "border-violet-500 bg-violet-950/40 text-violet-300" : "border-zinc-700 text-zinc-400 hover:border-zinc-600"
          }`}
        >
          Service
        </button>
      </div>

      <div>
        <label className="block text-sm font-medium text-zinc-400 mb-1">Name *</label>
        <input
          name="name"
          required
          defaultValue={defaultValues?.name}
          placeholder={isService ? "Virus removal, Bench labor…" : "Screen replacement, SSD 1TB…"}
          className={inputCls}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium text-zinc-400 mb-1">SKU</label>
          <input name="sku" defaultValue={defaultValues?.sku ?? ""} placeholder="Optional" className={inputCls} />
        </div>
        <div>
          <label className="block text-sm font-medium text-zinc-400 mb-1">
            {isService ? (rateType === "HOURLY" ? "Rate ($/hr)" : "Flat rate ($)") : "Sell price"}
          </label>
          <input
            name="sellPrice"
            type="number"
            min={0}
            step="0.01"
            defaultValue={defaultValues?.sellPrice ?? 0}
            className={inputCls}
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-zinc-400 mb-1">Description</label>
        <textarea
          name="description"
          rows={2}
          defaultValue={defaultValues?.description ?? ""}
          className={`${inputCls} resize-none`}
        />
      </div>

      {/* SERVICE-only: rate type */}
      {isService && (
        <div>
          <label className="block text-sm font-medium text-zinc-400 mb-1">Pricing</label>
          <input type="hidden" name="rateType" value={rateType} />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setRateType("FLAT")}
              className={`flex-1 py-2 text-sm rounded-lg border transition-colors ${
                rateType === "FLAT" ? "border-violet-500 bg-violet-950/40 text-violet-300" : "border-zinc-700 text-zinc-400 hover:border-zinc-600"
              }`}
            >
              Flat fee
            </button>
            <button
              type="button"
              onClick={() => setRateType("HOURLY")}
              className={`flex-1 py-2 text-sm rounded-lg border transition-colors ${
                rateType === "HOURLY" ? "border-violet-500 bg-violet-950/40 text-violet-300" : "border-zinc-700 text-zinc-400 hover:border-zinc-600"
              }`}
            >
              Hourly
            </button>
          </div>
          {rateType === "HOURLY" && (
            <p className="text-xs text-zinc-600 mt-1">When added to a ticket, hours prefill from the ticket&apos;s logged time.</p>
          )}
        </div>
      )}

      {/* PART-only: inventory fields */}
      {!isService && (
        <>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-1">Qty on hand</label>
              <input name="quantityOnHand" type="number" min={0} defaultValue={defaultValues?.quantityOnHand ?? 0} className={inputCls} />
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-1">Cost price</label>
              <input name="costPrice" type="number" min={0} step="0.01" defaultValue={defaultValues?.costPrice ?? 0} className={inputCls} />
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-1">Low-stock at</label>
              <input name="lowStockThreshold" type="number" min={0} defaultValue={defaultValues?.lowStockThreshold ?? 2} className={inputCls} />
            </div>
          </div>
          <div className="border-t border-zinc-700 pt-4 space-y-3">
            <p className="text-xs font-medium text-zinc-500 uppercase tracking-wide">Reorder Tracking</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-zinc-400 mb-1">On order</label>
                <input name="onOrderQty" type="number" min={0} defaultValue={defaultValues?.onOrderQty ?? 0} className={inputCls} />
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-400 mb-1">Reorder URL</label>
                <input name="reorderUrl" type="url" defaultValue={defaultValues?.reorderUrl ?? ""} placeholder="https://supplier.com/…" className={inputCls} />
              </div>
            </div>
          </div>
        </>
      )}

      {/* Flags */}
      <div className="flex items-center gap-6 border-t border-zinc-700 pt-4">
        <label className="flex items-center gap-2 cursor-pointer text-sm text-zinc-400">
          <input type="checkbox" name="taxable" defaultChecked={defaultValues?.taxable ?? true} className="w-4 h-4 rounded accent-violet-500" />
          Taxable
        </label>
        <label className="flex items-center gap-2 cursor-pointer text-sm text-zinc-400">
          <input type="checkbox" name="active" defaultChecked={defaultValues?.active ?? true} className="w-4 h-4 rounded accent-violet-500" />
          Active
        </label>
      </div>

      {error && (
        <p className="text-sm text-red-400 bg-red-950/40 border border-red-800 rounded-lg px-3 py-2">{error}</p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="w-full py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"
      >
        {pending ? "Saving…" : saved ? "Saved!" : isService ? "Save service" : "Save part"}
      </button>
    </form>
  )
}
