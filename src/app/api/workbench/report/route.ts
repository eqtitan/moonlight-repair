import { NextRequest, NextResponse } from "next/server"
import { authorize, bearerToken, MAX_REPORT_BYTES, parseReportSummary, saveReport, workbenchEnabled } from "@/lib/workbench"
import { channelsReady } from "@/lib/reminder-send"
import { sendEmailComm } from "@/lib/notify"
import { escapeHtml, greeting } from "@/lib/html"
import { getBusinessInfo } from "@/lib/settings"
import { prisma } from "@/lib/prisma"

// POST multipart: report (the HTML work report), summary (JSON: { lines, session?, technician?, ... }),
// emailCustomer ("true" to email the customer the summary). Saving the report ends the session.
export async function POST(req: NextRequest) {
  if (!(await workbenchEnabled())) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const auth = await authorize(bearerToken(req.headers.get("authorization")))
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const declared = Number(req.headers.get("content-length") ?? "0")
  if (declared > MAX_REPORT_BYTES + 256 * 1024) return NextResponse.json({ error: "Report too large" }, { status: 413 })

  const form = await req.formData().catch(() => null)
  const file = form?.get("report")
  const summary = parseReportSummary(form?.get("summary"))
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "No report file" }, { status: 400 })
  if (file.size > MAX_REPORT_BYTES) return NextResponse.json({ error: "Report too large" }, { status: 413 })
  if (!summary) return NextResponse.json({ error: "Missing or invalid summary" }, { status: 400 })

  const saved = await saveReport(auth, Buffer.from(await file.arrayBuffer()), summary)

  let emailed = false
  if (form?.get("emailCustomer") === "true" && auth.customerEmail && (await channelsReady()).email) {
    const shop = await getBusinessInfo()
    const html =
      `<p>${escapeHtml(greeting(auth.ticket.customer.name))}</p>` +
      `<p>Here is what we did on your computer (ticket ${escapeHtml(auth.ticket.ticketCode)}):</p>` +
      `<ul>${summary.lines.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>` +
      `<p>${escapeHtml(shop.name)}${shop.phone ? ` · ${escapeHtml(shop.phone)}` : ""}</p>`
    emailed = await sendEmailComm(auth.customerEmail, `Work report for ticket ${auth.ticket.ticketCode}`, html, {
      customerId: auth.customerId,
      ticketId: auth.ticketId,
    })
  }

  await prisma.auditLog.create({
    data: {
      userId: "workbench", userName: "Workbench", action: "workbench.report", entityType: "ticket",
      entityId: auth.ticket.ticketCode, detail: `${summary.lines.length} line(s)${emailed ? ", emailed" : ""}`,
    },
  }).catch(() => undefined)

  return NextResponse.json({ fileId: saved.fileId, noteId: saved.noteId, emailed })
}
