import { prisma } from "@/lib/prisma"
import { notFound } from "next/navigation"
import Link from "next/link"
import { getSettings } from "@/lib/settings"
import { parseLabelTemplate } from "@/lib/label"
import { DeviceLabelClient } from "./device-label-client"
import { requireUser } from "@/lib/auth"
import { publicUrl } from "@/lib/public-url"

export default async function DeviceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser()
  const { id } = await params

  const device = await prisma.device.findUnique({
    where: { id },
    include: {
      customer: true,
      tickets: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  })

  if (!device) notFound()

  const settings = await getSettings(["business_name", "business_phone", "business_address", "business_email", "label_template"])
  const businessName = settings.business_name ?? "Moonlight"
  const baseUrl = publicUrl() || "http://localhost:7070"
  const template = parseLabelTemplate(settings.label_template)
  const latestTicket = device.tickets[0] ?? null

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="flex items-center gap-3">
        {latestTicket && (
          <>
            <Link href={`/tickets/${latestTicket.id}`} className="text-zinc-500 hover:text-zinc-300 text-sm">
              ← Ticket {latestTicket.ticketCode}
            </Link>
            <span className="text-zinc-700">/</span>
          </>
        )}
        <h1 className="text-xl font-bold text-white">Device Label</h1>
      </div>

      <DeviceLabelClient
        device={device}
        customer={device.customer}
        businessName={businessName}
        businessPhone={settings.business_phone ?? ""}
        businessAddress={settings.business_address ?? ""}
        businessEmail={settings.business_email ?? ""}
        baseUrl={baseUrl}
        template={template}
      />
    </div>
  )
}
