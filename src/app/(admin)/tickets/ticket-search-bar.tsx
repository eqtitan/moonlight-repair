"use client"

import { useRouter, usePathname } from "next/navigation"
import { useTransition } from "react"

type Tech = { id: string; name: string }

export function TicketSearchBar({
  defaultQuery,
  defaultTech,
  technicians,
  status,
  bench = "",
}: {
  defaultQuery: string
  defaultTech: string
  technicians: Tech[]
  status: string
  bench?: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const [, startTransition] = useTransition()

  function buildUrl(q: string, tech: string) {
    const params = new URLSearchParams()
    if (status !== "ALL") params.set("status", status)
    if (q) params.set("q", q)
    if (tech) params.set("tech", tech)
    if (bench) params.set("bench", bench)
    return `${pathname}${params.toString() ? `?${params}` : ""}`
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const fd = new FormData(e.currentTarget)
        const q = (fd.get("q") as string) ?? ""
        const tech = (fd.get("tech") as string) ?? ""
        startTransition(() => router.push(buildUrl(q, tech)))
      }}
      className="flex gap-2"
    >
      <input
        name="q"
        defaultValue={defaultQuery}
        placeholder="Search ticket code, issue, customer…"
        className="flex-1 px-3 py-2 bg-zinc-900 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-500 text-sm"
      />
      {technicians.length > 0 && (
        <select
          name="tech"
          defaultValue={defaultTech}
          className="px-3 py-2 bg-zinc-900 border border-zinc-700 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-violet-500 text-sm"
        >
          <option value="">All techs</option>
          <option value="unassigned">Unassigned</option>
          {technicians.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
      )}
      <button
        type="submit"
        className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-sm font-medium rounded-lg transition-colors"
      >
        Search
      </button>
      {(defaultQuery || defaultTech) && (
        <a
          href={status !== "ALL" ? `/tickets?status=${status}` : "/tickets"}
          className="px-3 py-2 text-zinc-500 hover:text-zinc-300 text-sm rounded-lg transition-colors"
        >
          Clear
        </a>
      )}
    </form>
  )
}
