import { prisma } from "@/lib/prisma"
import { notFound } from "next/navigation"
import { getSettings } from "@/lib/settings"
import { formatDate } from "@/lib/utils"
import { PrintButton } from "./print-button"
import { requireUser } from "@/lib/auth"

export const dynamic = "force-dynamic"

const CSS = `
  .auth-screen { background: #fff; min-height: 100vh; }
  .auth-page { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 13px; color: #111; background: #fff; padding: 40px; max-width: 720px; margin: auto; line-height: 1.5; }
  .auth-page * { box-sizing: border-box; }
  .auth-page .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; padding-bottom: 16px; border-bottom: 2px solid #111; }
  .auth-page .business h1 { font-size: 20px; font-weight: 700; }
  .auth-page .business p { font-size: 12px; color: #555; margin-top: 2px; }
  .auth-page .meta { text-align: right; font-size: 12px; color: #555; }
  .auth-page .meta strong { font-size: 15px; color: #111; font-weight: 700; display: block; margin-bottom: 4px; }
  .auth-page .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 24px; background: #f5f5f5; border-radius: 8px; padding: 16px; margin-bottom: 20px; font-size: 12px; }
  .auth-page .grid .label { color: #888; text-transform: uppercase; font-size: 10px; letter-spacing: 0.05em; }
  .auth-page .terms { white-space: pre-wrap; font-size: 11.5px; color: #222; border: 1px solid #e0e0e0; border-radius: 8px; padding: 16px; margin-bottom: 28px; }
  .auth-page .checklist { margin-bottom: 20px; }
  .auth-page .checklist h3 { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: #888; margin-bottom: 8px; }
  .auth-page .checklist ul { list-style: none; padding: 0; margin: 0; columns: 2; column-gap: 24px; }
  .auth-page .checklist li { display: flex; align-items: baseline; gap: 6px; font-size: 12px; margin-bottom: 6px; break-inside: avoid; }
  .auth-page .checklist .box { display: inline-block; width: 10px; height: 10px; border: 1px solid #111; flex-shrink: 0; }
  .auth-page .sign-row { display: flex; gap: 32px; margin-top: 40px; }
  .auth-page .sign-row .line { flex: 1; border-top: 1px solid #111; padding-top: 4px; font-size: 11px; color: #555; }
  .auth-page .sign-row .date { width: 160px; border-top: 1px solid #111; padding-top: 4px; font-size: 11px; color: #555; }
  .auth-page .printed { margin-top: 28px; border-top: 1px solid #111; padding-top: 4px; font-size: 11px; color: #555; width: 60%; }
  @media print { .auth-page { padding: 20px; } .no-print { display: none; } }
`

export default async function AuthorizationPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser()
  const { id } = await params
  const ticket = await prisma.ticket.findUnique({
    where: { id },
    include: { customer: true, device: true, checklistItems: { orderBy: { sortOrder: "asc" } } },
  })
  if (!ticket) notFound()

  const s = await getSettings([
    "business_name", "business_phone", "business_email", "business_address",
    "intake_terms", "intake_terms_version",
  ])

  // Intake notes live on the ticket; tickets from before 0.5.4 fall back to the device.
  const reportedIssue = ticket.reportedIssue ?? ticket.device?.reportedIssue ?? null
  const conditionNotes = ticket.conditionNotes ?? ticket.device?.conditionNotes ?? null
  const deviceLabel = ticket.device
    ? [ticket.device.brand, ticket.device.model].filter(Boolean).join(" ") || ticket.device.type
    : "—"

  return (
    <div className="auth-screen">
      <title>{`Work Authorization — ${ticket.ticketCode}`}</title>
      <style>{CSS}</style>

      <div className="auth-page">
        <PrintButton />

        <div className="header">
          <div className="business">
            <h1>{s.business_name ?? "Moonlight"}</h1>
            {s.business_address && <p>{s.business_address}</p>}
            {s.business_phone && <p>{s.business_phone}</p>}
            {s.business_email && <p>{s.business_email}</p>}
          </div>
          <div className="meta">
            <strong>WORK AUTHORIZATION</strong>
            <p>Ticket: {ticket.ticketCode}</p>
            <p>Date: {formatDate(ticket.createdAt)}</p>
          </div>
        </div>

        <div className="grid">
          <div><span className="label">Customer</span><div>{ticket.customer.name}</div></div>
          <div><span className="label">Phone</span><div>{ticket.customer.phone ?? "—"}</div></div>
          <div><span className="label">Device</span><div>{deviceLabel}</div></div>
          <div><span className="label">Serial</span><div>{ticket.device?.serialNumber ?? "—"}</div></div>
          <div style={{ gridColumn: "1 / -1" }}><span className="label">Reported issue</span><div>{ticket.title}{reportedIssue ? ` — ${reportedIssue}` : ""}</div></div>
          {conditionNotes && (
            <div style={{ gridColumn: "1 / -1" }}><span className="label">Condition at intake</span><div>{conditionNotes}</div></div>
          )}
        </div>

        {ticket.checklistItems.length > 0 && (
          <div className="checklist">
            <h3>Diagnostic Checklist</h3>
            <ul>
              {ticket.checklistItems.map((item) => (
                <li key={item.id}>
                  <span className="box" />
                  {item.label}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="terms">{s.intake_terms ?? "No terms configured. Add them in Settings → Forms."}</div>

        <div className="sign-row">
          <div className="line">Customer signature</div>
          <div className="date">Date</div>
        </div>
        <div className="printed">Printed name</div>

        <p style={{ marginTop: 24, fontSize: 10, color: "#999" }}>
          Terms version {s.intake_terms_version ?? "1"}
        </p>
      </div>
    </div>
  )
}
