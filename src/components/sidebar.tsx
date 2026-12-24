"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState, useEffect } from "react"
import { cn } from "@/lib/utils"
import {
  LayoutDashboard,
  Users,
  ClipboardList,
  Package,
  FileText,
  CalendarDays,
  BarChart3,
  Receipt,
  Moon,
  ScrollText,
  LogOut,
  Menu,
  X,
  ListChecks,
  ShoppingBag,
  BellRing,
} from "lucide-react"
import { QrScannerButton } from "@/components/qr-scanner"
import { GlobalSearch } from "@/components/global-search"

const nav = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/customers", label: "Customers", icon: Users },
  { href: "/tickets", label: "Tickets", icon: ClipboardList },
  { href: "/sales", label: "Retail Sales", icon: ShoppingBag },
  { href: "/inventory", label: "Inventory", icon: Package },
  { href: "/invoices", label: "Invoices", icon: FileText },
  { href: "/appointments", label: "Appointments", icon: CalendarDays },
  { href: "/reminders", label: "Reminders", icon: BellRing },
  { href: "/checklists", label: "Checklists", icon: ListChecks },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/reports", label: "Reports", icon: Receipt },
]

export function Sidebar({
  businessName,
  userName,
  canManage,
}: {
  businessName: string
  userName?: string
  canManage?: boolean
}) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)

  // Close the mobile drawer whenever the route changes.
  useEffect(() => {
    setOpen(false)
  }, [pathname])

  return (
    <>
      {/* Mobile hamburger — fixed top-left, hidden on lg+ */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open menu"
        className="lg:hidden fixed top-1.5 left-3 z-50 p-2 rounded-lg text-zinc-300 hover:bg-zinc-800 bg-zinc-950/80 backdrop-blur"
      >
        <Menu className="w-5 h-5" />
      </button>

      {/* Backdrop when drawer open (mobile only) */}
      {open && (
        <div
          onClick={() => setOpen(false)}
          className="lg:hidden fixed inset-0 bg-black/60 z-30"
          aria-hidden
        />
      )}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 w-56 bg-zinc-950 border-r border-zinc-800 flex flex-col z-40 transform transition-transform duration-200 lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="flex items-center gap-2 px-4 py-4 border-b border-zinc-800">
          <Moon className="w-5 h-5 text-violet-400 flex-shrink-0" />
          <span className="font-semibold text-white text-sm truncate flex-1">{businessName}</span>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close menu"
            className="lg:hidden p-1 rounded text-zinc-500 hover:text-zinc-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

      <nav className="flex-1 px-2 py-3 space-y-0.5 overflow-y-auto">
        {nav.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href)
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
                active
                  ? "bg-violet-600/20 text-violet-300"
                  : "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
              )}
            >
              <Icon className="w-4 h-4 flex-shrink-0" />
              {label}
            </Link>
          )
        })}
      </nav>

      <div className="px-2 py-3 border-t border-zinc-800 space-y-1">
        <GlobalSearch />
        <div className="px-1 pb-1">
          <QrScannerButton />
        </div>
        {canManage && (
          <Link
            href="/audit"
            className={cn(
              "flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
              pathname.startsWith("/audit")
                ? "bg-violet-600/20 text-violet-300"
                : "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
            )}
          >
            <ScrollText className="w-4 h-4" />
            Audit Log
          </Link>
        )}
        <form action="/api/auth/logout" method="post">
          <button
            type="submit"
            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span className="flex-1 text-left">Sign out</span>
            {userName && <span className="text-xs text-zinc-600 truncate max-w-20">{userName}</span>}
          </button>
        </form>
      </div>
      </aside>
    </>
  )
}
