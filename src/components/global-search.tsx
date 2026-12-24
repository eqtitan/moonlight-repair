"use client"

import { useState, useEffect, useRef } from "react"
import { useRouter } from "next/navigation"
import { Search } from "lucide-react"

type SearchResult = {
  customers: { id: string; name: string; phone: string | null; email: string | null }[]
  tickets: { id: string; ticketCode: string; title: string; status: string; customer: { name: string } }[]
  parts: { id: string; name: string; sku: string | null; quantityOnHand: number }[]
}

const STATUS_LABELS: Record<string, string> = {
  INTAKE: "Intake", DIAGNOSE: "Diagnose", QUOTE_SENT: "Quote Sent",
  APPROVED: "Approved", IN_REPAIR: "In Repair", READY: "Ready",
  CLOSED: "Closed", CANCELLED: "Cancelled",
}

export function GlobalSearch() {
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<SearchResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const router = useRouter()

  useEffect(() => {
    if (query.length < 2) { setResults(null); return }
    setLoading(true)
    const t = setTimeout(async () => {
      const r = await fetch(`/api/search?q=${encodeURIComponent(query)}`)
      const data = await r.json()
      setResults(data)
      setLoading(false)
    }, 200)
    return () => clearTimeout(t)
  }, [query])

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault()
        inputRef.current?.focus()
        setOpen(true)
      }
      if (e.key === "Escape") { setOpen(false); inputRef.current?.blur() }
    }
    document.addEventListener("keydown", handleKey)
    return () => document.removeEventListener("keydown", handleKey)
  }, [])

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener("mousedown", handleClick)
    return () => document.removeEventListener("mousedown", handleClick)
  }, [])

  const hasResults = results && (results.customers.length + results.tickets.length + results.parts.length) > 0

  function navigate(href: string) {
    setOpen(false); setQuery(""); setResults(null)
    router.push(href)
  }

  return (
    <div ref={containerRef} className="relative px-2 pb-2">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-500 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setOpen(true) }}
          onFocus={() => setOpen(true)}
          placeholder="Search… ⌘K"
          className="w-full pl-8 pr-3 py-1.5 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 text-xs focus:outline-none focus:ring-2 focus:ring-violet-500"
        />
      </div>

      {open && query.length >= 2 && (
        <div className="absolute left-2 right-2 top-full mt-1 bg-zinc-900 border border-zinc-700 rounded-xl shadow-xl z-50 overflow-hidden max-h-80 overflow-y-auto">
          {loading && <p className="px-4 py-3 text-xs text-zinc-500">Searching…</p>}
          {!loading && !hasResults && <p className="px-4 py-3 text-xs text-zinc-500">No results for "{query}"</p>}
          {!loading && hasResults && (
            <>
              {results!.customers.length > 0 && (
                <section>
                  <p className="px-3 pt-2 pb-1 text-xs font-semibold text-zinc-500 uppercase tracking-wide">Customers</p>
                  {results!.customers.map((c) => (
                    <button key={c.id} onClick={() => navigate(`/customers/${c.id}`)}
                      className="w-full text-left px-3 py-2 hover:bg-zinc-800 transition-colors">
                      <p className="text-sm text-zinc-200">{c.name}</p>
                      {c.phone && <p className="text-xs text-zinc-500">{c.phone}</p>}
                    </button>
                  ))}
                </section>
              )}
              {results!.tickets.length > 0 && (
                <section>
                  <p className="px-3 pt-2 pb-1 text-xs font-semibold text-zinc-500 uppercase tracking-wide">Tickets</p>
                  {results!.tickets.map((t) => (
                    <button key={t.id} onClick={() => navigate(`/tickets/${t.id}`)}
                      className="w-full text-left px-3 py-2 hover:bg-zinc-800 transition-colors">
                      <p className="text-sm text-zinc-200">{t.title}</p>
                      <p className="text-xs text-zinc-500">{t.ticketCode} · {t.customer.name} · {STATUS_LABELS[t.status] ?? t.status}</p>
                    </button>
                  ))}
                </section>
              )}
              {results!.parts.length > 0 && (
                <section>
                  <p className="px-3 pt-2 pb-1 text-xs font-semibold text-zinc-500 uppercase tracking-wide">Parts</p>
                  {results!.parts.map((p) => (
                    <button key={p.id} onClick={() => navigate(`/inventory/${p.id}`)}
                      className="w-full text-left px-3 py-2 hover:bg-zinc-800 transition-colors">
                      <p className="text-sm text-zinc-200">{p.name}</p>
                      <p className="text-xs text-zinc-500">{p.sku ? `SKU: ${p.sku} · ` : ""}Stock: {p.quantityOnHand}</p>
                    </button>
                  ))}
                </section>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
