import { prisma } from "@/lib/prisma"
import { requirePageRole } from "@/lib/auth"
import { formatDateTime } from "@/lib/utils"

export const dynamic = "force-dynamic"

const ACTION_LABELS: Record<string, string> = {
  "auth.login": "Signed in",
  "ticket.create": "Created ticket",
  "ticket.status": "Changed status",
  "invoice.payment": "Recorded payment",
  "invoice.paid": "Marked paid",
  "part.adjust": "Adjusted stock",
}

export default async function AuditPage() {
  // Only admin + managers can view the audit trail
  await requirePageRole("MANAGER")

  const [logs, errors] = await Promise.all([
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 200 }),
    prisma.errorLog.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
  ])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Audit Log</h1>
        <p className="text-zinc-500 text-sm mt-1">Last 200 actions across the shop</p>
      </div>

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-x-auto">
        {logs.length === 0 ? (
          <div className="py-12 text-center text-zinc-500">No activity recorded yet</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-800">
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">When</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Who</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Action</th>
                <th className="text-left px-4 py-3 text-zinc-400 font-medium">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-zinc-800/40 transition-colors">
                  <td className="px-4 py-3 text-zinc-500 whitespace-nowrap">{formatDateTime(log.createdAt)}</td>
                  <td className="px-4 py-3 text-zinc-300">{log.userName}</td>
                  <td className="px-4 py-3 text-zinc-300">{ACTION_LABELS[log.action] ?? log.action}</td>
                  <td className="px-4 py-3 text-zinc-500">{log.detail ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Error log */}
      <div>
        <h2 className="text-lg font-bold text-white mb-1">Errors</h2>
        <p className="text-zinc-500 text-sm mb-3">Last 50 recorded errors</p>
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-x-auto">
          {errors.length === 0 ? (
            <div className="py-8 text-center text-zinc-500">No errors recorded 🎉</div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800">
                  <th className="text-left px-4 py-3 text-zinc-400 font-medium">When</th>
                  <th className="text-left px-4 py-3 text-zinc-400 font-medium">Context</th>
                  <th className="text-left px-4 py-3 text-zinc-400 font-medium">Message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {errors.map((e) => (
                  <tr key={e.id} className="hover:bg-zinc-800/40 transition-colors align-top">
                    <td className="px-4 py-3 text-zinc-500 whitespace-nowrap">{formatDateTime(e.createdAt)}</td>
                    <td className="px-4 py-3 text-zinc-400 font-mono text-xs">{e.context}</td>
                    <td className="px-4 py-3 text-red-300">{e.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
