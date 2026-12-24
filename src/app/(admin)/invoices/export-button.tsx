"use client"

import { useState } from "react"

export function ExportButton() {
  const [open, setOpen] = useState(false)
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")

  function download() {
    const params = new URLSearchParams()
    if (from) params.set("from", from)
    if (to) params.set("to", to)
    window.location.href = `/api/invoices/export${params.toString() ? `?${params}` : ""}`
    setOpen(false)
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-sm font-medium rounded-lg transition-colors"
      >
        Export paid (CSV)
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 z-20 bg-zinc-900 border border-zinc-700 rounded-xl p-4 w-64 shadow-xl space-y-3">
          <p className="text-xs text-zinc-400">Export paid invoices and walk-in sales for accounting. Leave blank for all time.</p>
          <div>
            <label className="block text-xs text-zinc-500 mb-1">From</label>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)}
              className="w-full px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500" />
          </div>
          <div>
            <label className="block text-xs text-zinc-500 mb-1">To</label>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)}
              className="w-full px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500" />
          </div>
          <button onClick={download}
            className="w-full py-2 bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium rounded-lg transition-colors">
            Download CSV
          </button>
        </div>
      )}
    </div>
  )
}
