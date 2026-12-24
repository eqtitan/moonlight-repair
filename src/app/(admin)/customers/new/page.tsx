import Link from "next/link"
import { CustomerForm } from "@/components/customer-form"
import { createCustomerAction } from "../actions"
import { requireUser } from "@/lib/auth"
import { referralSourceOptions } from "@/lib/referral-source-db"

export default async function NewCustomerPage() {
  await requireUser()
  const referralSources = await referralSourceOptions()
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/customers" className="text-zinc-500 hover:text-zinc-300 text-sm">
          ← Customers
        </Link>
        <span className="text-zinc-700">/</span>
        <h1 className="text-xl font-bold text-white">New Customer</h1>
      </div>

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6">
        <CustomerForm referralSources={referralSources} action={createCustomerAction} submitLabel="Create customer" />
      </div>
    </div>
  )
}
