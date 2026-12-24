"use client"

import { useState, useTransition } from "react"
import { ReferralSourceSelect } from "@/components/referral-source-select"
type Customer = {
  name: string
  firstName?: string | null
  lastName?: string | null
  phone: string | null
  email: string | null
  address: string | null
  notes: string | null
  smsOptIn: boolean
  referralSourceId?: string | null
}

type Props = {
  customer?: Customer
  referralSources?: { id: string; name: string }[]
  action: (formData: FormData) => Promise<{ error?: string; success?: boolean } | void>
  submitLabel?: string
}

export function CustomerForm({ customer, referralSources = [], action, submitLabel = "Save" }: Props) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      const result = await action(fd)
      if (result?.error) setError(result.error)
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 max-w-lg">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium text-zinc-400 mb-1">
            First name <span className="text-red-400">*</span>
          </label>
          <input
            name="firstName"
            defaultValue={customer?.firstName ?? ""}
            required
            className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-zinc-400 mb-1">Last name <span className="text-red-400">*</span></label>
          <input
            name="lastName"
            defaultValue={customer?.lastName ?? ""}
            required
            className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent text-sm"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium text-zinc-400 mb-1">Phone <span className="text-red-400">*</span></label>
          <input
            name="phone"
            type="tel"
            required
            defaultValue={customer?.phone ?? ""}
            className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-zinc-400 mb-1">Email</label>
          <input
            name="email"
            type="email"
            defaultValue={customer?.email ?? ""}
            className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent text-sm"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-zinc-400 mb-1">Address</label>
        <input
          name="address"
          defaultValue={customer?.address ?? ""}
          placeholder="123 Main St, City, ST 12345"
          className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent text-sm"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-zinc-400 mb-1">Notes</label>
        <textarea
          name="notes"
          rows={3}
          defaultValue={customer?.notes ?? ""}
          className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent text-sm resize-none"
        />
      </div>

      <label className="flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox"
          name="smsOptIn"
          defaultChecked={customer?.smsOptIn ?? false}
          className="w-4 h-4 rounded accent-violet-500"
        />
        <span className="text-sm text-zinc-400">Opt in to SMS status updates</span>
      </label>

      <ReferralSourceSelect name="referralSourceId" options={referralSources} defaultValue={customer?.referralSourceId} />

      {error && (
        <p className="text-sm text-red-400 bg-red-950/40 border border-red-800 rounded-lg px-3 py-2">{error}</p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="px-4 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"
      >
        {pending ? "Saving…" : submitLabel}
      </button>
    </form>
  )
}
