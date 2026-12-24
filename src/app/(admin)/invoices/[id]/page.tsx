import { requireUser } from "@/lib/auth"
import { hasRole } from "@/lib/roles"
import { parseRevisionSnapshot } from "@/lib/invoice-reissue"
import { prisma } from "@/lib/prisma"
import { notFound } from "next/navigation"
import Link from "next/link"
import { getSettings } from "@/lib/settings"
import { InvoiceDetailClient } from "./invoice-detail-client"
import {
  sendInvoiceAction,
  markPaidAction,
  voidInvoiceAction,
  generateSquareLinkAction,
  recordPaymentAction,
} from "../actions"

export default async function InvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  const { id } = await params

  const invoice = await prisma.invoice.findUnique({
    where: { id },
    include: {
      ticket: { include: { customer: true, device: true } },
      payments: { orderBy: { createdAt: "asc" } },
      revisions: { orderBy: { revision: "desc" } },
      squareLinks: { where: { closedAt: null }, orderBy: { createdAt: "desc" }, take: 1 },
    },
  })

  if (!invoice) notFound()

  const settings = await getSettings(["square_access_token", "square_location_id", "business_name"])
  const hasSquare = !!(settings.square_access_token && settings.square_location_id)

  const markSent = sendInvoiceAction.bind(null, id)
  const generateLink = generateSquareLinkAction.bind(null, id)

  return (
    <InvoiceDetailClient
      invoice={invoice}
      hasSquare={hasSquare}
      squareLinkCents={invoice.squareLinks[0]?.amountCents ?? null}
      businessName={settings.business_name ?? "Moonlight"}
      onMarkSent={markSent}
      onMarkPaid={markPaidAction.bind(null, id)}
      onVoid={voidInvoiceAction.bind(null, id)}
      onGenerateSquareLink={generateLink}
      onRecordPayment={recordPaymentAction.bind(null, id)}
      canReissue={hasRole(user.role, "MANAGER")}
      revisions={invoice.revisions.map((r) => ({
        revision: r.revision,
        voidedAt: r.voidedAt,
        voidedBy: r.voidedBy,
        reissuedAt: r.createdAt,
        reissuedBy: r.reissuedBy,
        snapshot: parseRevisionSnapshot(r.snapshot),
      }))}
    />
  )
}
