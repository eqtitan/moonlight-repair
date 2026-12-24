import { prisma } from "@/lib/prisma"
import Link from "next/link"
import { formatDate } from "@/lib/utils"
import { requireUser } from "@/lib/auth"

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>
}) {
  await requireUser()
  const { q } = await searchParams

  const customers = await prisma.customer.findMany({
    where: q
      ? {
          OR: [
            { name: { contains: q } },
            { phone: { contains: q } },
            { email: { contains: q } },
          ],
        }
      : undefined,
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    include: { _count: { select: { tickets: true } } },
  })

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">Customers</h1>
        <Link
          href="/customers/new"
          className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium rounded-lg transition-colors"
        >
          + New customer
        </Link>
      </div>

      <form method="GET" className="flex gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search name, phone, email…"
          className="flex-1 px-3 py-2 bg-zinc-900 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-500 text-sm"
        />
        <button
          type="submit"
          className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-sm rounded-lg transition-colors"
        >
          Search
        </button>
        {q && (
          <Link href="/customers" className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-400 text-sm rounded-lg transition-colors">
            Clear
          </Link>
        )}
      </form>

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-x-auto">
        {customers.length === 0 ? (
          <div className="py-12 text-center text-zinc-500">
            {q ? `No customers matching "${q}"` : "No customers yet — add your first one"}
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-800">
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Name</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Phone</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Email</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Tickets</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Added</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {customers.map((c) => (
                <tr key={c.id} className="hover:bg-zinc-800/40 transition-colors">
                  <td className="px-4 py-3">
                    <Link href={`/customers/${c.id}`} className="text-white hover:text-violet-300 font-medium">
                      {c.name}
                    </Link>
                    {c.smsOptIn && (
                      <span className="ml-2 text-xs text-teal-400" title="SMS opt-in">📱</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-zinc-400">{c.phone ?? "—"}</td>
                  <td className="px-4 py-3 text-zinc-400">{c.email ?? "—"}</td>
                  <td className="px-4 py-3 text-zinc-400">{c._count.tickets}</td>
                  <td className="px-4 py-3 text-zinc-500">{formatDate(c.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
