"use client"

import { useState, useTransition } from "react"
import { CustomerForm } from "@/components/customer-form"

type Customer = {
  name: string
  firstName: string | null
  lastName: string | null
  phone: string | null
  email: string | null
  address: string | null
  notes: string | null
  smsOptIn: boolean
  referralSourceId: string | null
}

export function CustomerEditClient({
  customer,
  referralSources,
  action,
}: {
  customer: Customer
  referralSources: { id: string; name: string }[]
  action: (formData: FormData) => Promise<{ error?: string; success?: boolean } | void>
}) {
  const [saved, setSaved] = useState(false)
  const [, startTransition] = useTransition()

  const wrappedAction = async (fd: FormData) => {
    const result = await action(fd)
    if (result?.success) {
      startTransition(() => setSaved(true))
      setTimeout(() => setSaved(false), 2500)
    }
    return result
  }

  return (
    <>
      <CustomerForm customer={customer} referralSources={referralSources} action={wrappedAction} submitLabel="Save changes" />
      {saved && (
        <p className="mt-2 text-sm text-emerald-400">Saved.</p>
      )}
    </>
  )
}
