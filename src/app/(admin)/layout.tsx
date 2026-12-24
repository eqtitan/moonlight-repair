import { getCurrentUser } from "@/lib/auth"
import { getSetting } from "@/lib/settings"
import { redirect } from "next/navigation"
import Link from "next/link"
import { Settings } from "lucide-react"
import { Sidebar } from "@/components/sidebar"

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser()
  if (!user) redirect("/login")

  const businessName = (await getSetting("business_name")) ?? "Moonlight"
  const canManage = user.role === "ADMIN" || user.role === "MANAGER"

  return (
    <div className="lg:flex h-screen lg:overflow-hidden">
      <Sidebar businessName={businessName} userName={user.name} canManage={canManage} />
      <main className="flex-1 lg:ml-56 overflow-y-auto h-screen">
        {/* Header bar: reserves space for the mobile hamburger (left) and holds the gear (right) */}
        <div className="flex justify-end items-center gap-2 h-12 pl-14 pr-4 lg:px-6 border-b border-zinc-800/60">
          {canManage && (
            <Link
              href="/settings"
              title="Settings"
              aria-label="Settings"
              className="p-2 rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
            >
              <Settings className="w-4 h-4" />
            </Link>
          )}
        </div>
        <div className="p-4 lg:p-6">{children}</div>
      </main>
    </div>
  )
}
