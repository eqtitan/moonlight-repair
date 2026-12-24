import { prisma } from "@/lib/prisma"
import Link from "next/link"
import { requireUser } from "@/lib/auth"

export default async function ChecklistsPage() {
  await requireUser()
  const templates = await prisma.checklistTemplate.findMany({
    orderBy: { createdAt: "asc" },
    include: { items: { orderBy: { sortOrder: "asc" } } },
  })

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Diagnostic Checklists</h1>
          <p className="text-sm text-zinc-500 mt-1">Reusable checklists to attach to tickets at intake (e.g. &ldquo;Phone screen repair&rdquo;).</p>
        </div>
        <Link
          href="/checklists/new"
          className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium rounded-lg transition-colors"
        >
          + New checklist
        </Link>
      </div>

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
        {templates.length === 0 ? (
          <div className="py-12 text-center text-zinc-500">
            Nothing here yet.{" "}
            <Link href="/checklists/new" className="text-violet-400 hover:text-violet-300">Create your first checklist</Link>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-800">
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Name</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Device type</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Items</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {templates.map((t) => (
                <tr key={t.id} className={`hover:bg-zinc-800/40 transition-colors ${t.active ? "" : "opacity-50"}`}>
                  <td className="px-4 py-3">
                    <Link href={`/checklists/${t.id}`} className="text-white hover:text-violet-300 font-medium">{t.name}</Link>
                  </td>
                  <td className="px-4 py-3 text-zinc-400">{t.deviceTypeHint ?? "—"}</td>
                  <td className="px-4 py-3 text-zinc-400">{t.items.length}</td>
                  <td className="px-4 py-3">
                    {t.active ? (
                      <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-emerald-900/60 text-emerald-300">Active</span>
                    ) : (
                      <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-zinc-800 text-zinc-500">Inactive</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
