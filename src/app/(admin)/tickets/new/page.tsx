import { prisma } from "@/lib/prisma"
import Link from "next/link"
import { TicketIntakeForm } from "./ticket-intake-form"
import { createTicketAction } from "../actions"
import { getSettings } from "@/lib/settings"
import { requireUser } from "@/lib/auth"
import { referralSourceOptions } from "@/lib/referral-source-db"
import { parseCommonProblems } from "@/lib/common-problems"

function splitLines(v?: string): string[] {
  return (v ?? "").split("\n").map((s) => s.trim()).filter(Boolean)
}

export default async function NewTicketPage({
  searchParams,
}: {
  searchParams: Promise<{ customerId?: string }>
}) {
  await requireUser()
  const { customerId } = await searchParams

  const [customerRows, settings, checklistTemplates, referralSources] = await Promise.all([
    prisma.customer.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true, name: true, phone: true,
        devices: {
          orderBy: { createdAt: "desc" },
          select: { id: true, type: true, brand: true, model: true, serialNumber: true, customerPassword: true },
        },
      },
    }),
    getSettings(["device_types", "condition_notes", "common_problems"]),
    prisma.checklistTemplate.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, deviceTypeHint: true },
    }),
    referralSourceOptions(),
  ])

  // Returning customers can pick a device they've brought in before. The
  // stored (encrypted) PIN never goes to the browser, only whether one exists.
  const customers = customerRows.map((c) => ({
    ...c,
    devices: c.devices.map(({ customerPassword, ...d }) => ({ ...d, hasPassword: !!customerPassword })),
  }))

  const deviceTypes = splitLines(settings.device_types)
  const conditionNoteOptions = splitLines(settings.condition_notes)

  const preselectedCustomer = customerId
    ? customers.find((c) => c.id === customerId) ?? null
    : null

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="flex items-center gap-3">
        <Link href="/tickets" className="text-zinc-500 hover:text-zinc-300 text-sm">← Tickets</Link>
        <span className="text-zinc-700">/</span>
        <h1 className="text-xl font-bold text-white">New Ticket</h1>
      </div>

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6">
        <TicketIntakeForm
          customers={customers}
          preselectedCustomer={preselectedCustomer}
          deviceTypes={deviceTypes}
          conditionNoteOptions={conditionNoteOptions}
          checklistTemplates={checklistTemplates}
          referralSources={referralSources}
          commonProblems={parseCommonProblems(settings.common_problems).map((p) => p.name)}
          action={createTicketAction}
        />
      </div>
    </div>
  )
}
