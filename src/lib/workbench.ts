// Workbench integration (0.9.0): a tech starts a Workbench session from a ticket,
// Workbench redeems the one-time code for a token scoped to that ticket, reads the
// ticket summary and posts its work report back. Only SHA-256 hashes of codes and
// tokens are stored. Everything is off until the owner turns workbench_api_enabled on.
import { createHash, randomBytes, randomInt } from "crypto"
import { mkdir, writeFile } from "fs/promises"
import path from "path"
import { prisma } from "@/lib/prisma"
import { getSettings } from "@/lib/settings"

export const WORKBENCH_ENABLED_KEY = "workbench_api_enabled"
export const CODE_TTL_MS = 10 * 60 * 1000
export const TOKEN_TTL_MS = 24 * 60 * 60 * 1000
export const MAX_REPORT_BYTES = 5 * 1024 * 1024
export const TOKEN_PREFIX = "wb_"

export function uploadsDir(): string {
  return process.env.UPLOADS_DIR ?? "/data/uploads"
}

export async function workbenchEnabled(): Promise<boolean> {
  const s = await getSettings([WORKBENCH_ENABLED_KEY])
  return s[WORKBENCH_ENABLED_KEY] === "true"
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex")
}

/** Six digits, leading zeros kept, from the CSPRNG. */
export function newCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0")
}

export function newToken(): string {
  return TOKEN_PREFIX + randomBytes(32).toString("base64url")
}

/** Accepts "123456", "123 456" or "123-456"; anything else is not a code. */
export function normalizeCode(input: unknown): string | null {
  if (typeof input !== "string") return null
  const digits = input.replace(/[\s-]/g, "")
  return /^\d{6}$/.test(digits) ? digits : null
}

/** "Bearer wb_..." → the token, else null. */
export function bearerToken(header: string | null): string | null {
  const m = header?.match(/^Bearer\s+(wb_[A-Za-z0-9_-]{20,200})$/)
  return m ? m[1] : null
}

/** What Workbench is told about a ticket: enough to fill in its session, nothing financial. */
export type TicketSummary = {
  ticketCode: string
  title: string
  status: string
  reportedIssue: string | null
  customer: { name: string }
  device: { type: string; brand: string | null; model: string | null; serialNumber: string | null } | null
  technician: string | null
}

const summaryInclude = {
  customer: { select: { name: true } },
  device: { select: { type: true, brand: true, model: true, serialNumber: true } },
  assignedTo: { select: { name: true } },
} as const

type TicketWithSummary = {
  ticketCode: string; title: string; status: string; reportedIssue: string | null
  customer: { name: string }
  device: TicketSummary["device"]
  assignedTo: { name: string } | null
}

export function toSummary(t: TicketWithSummary): TicketSummary {
  return {
    ticketCode: t.ticketCode,
    title: t.title,
    status: t.status,
    reportedIssue: t.reportedIssue,
    customer: { name: t.customer.name },
    device: t.device,
    technician: t.assignedTo?.name ?? null,
  }
}

/**
 * Start a session for a ticket: returns the code to show the tech. Earlier codes for
 * the ticket that were never redeemed stop working, so only the newest code is valid.
 */
export async function startPairing(ticketId: string, createdBy: string, now = new Date()): Promise<{ code: string; expiresAt: Date }> {
  await prisma.workbenchPairing.updateMany({
    where: { ticketId, redeemedAt: null, revokedAt: null },
    data: { revokedAt: now },
  })
  // Codes are looked up by hash; avoid two live codes with the same digits.
  for (let i = 0; i < 20; i++) {
    const code = newCode()
    const codeHash = sha256(code)
    const clash = await prisma.workbenchPairing.findFirst({
      where: { codeHash, redeemedAt: null, revokedAt: null, codeExpiresAt: { gt: now } },
      select: { id: true },
    })
    if (clash) continue
    const expiresAt = new Date(now.getTime() + CODE_TTL_MS)
    await prisma.workbenchPairing.create({ data: { ticketId, codeHash, createdBy, codeExpiresAt: expiresAt } })
    return { code, expiresAt }
  }
  throw new Error("Could not pick a free pairing code")
}

export type Redeemed = { token: string; tokenExpiresAt: Date; ticket: TicketSummary }

/** One-time: a code works once, within its 10 minutes, and not after a newer code replaced it. */
export async function redeemCode(code: string, now = new Date()): Promise<Redeemed | null> {
  const pairing = await prisma.workbenchPairing.findFirst({
    where: { codeHash: sha256(code), redeemedAt: null, revokedAt: null, codeExpiresAt: { gt: now } },
    include: { ticket: { include: summaryInclude } },
  })
  if (!pairing) return null
  const token = newToken()
  const tokenExpiresAt = new Date(now.getTime() + TOKEN_TTL_MS)
  // Conditional update: two Workbench copies racing for one code can't both win.
  const won = await prisma.workbenchPairing.updateMany({
    where: { id: pairing.id, redeemedAt: null },
    data: { redeemedAt: now, tokenHash: sha256(token), tokenExpiresAt },
  })
  if (won.count !== 1) return null
  return { token, tokenExpiresAt, ticket: toSummary(pairing.ticket) }
}

export type Authorized = { pairingId: string; ticketId: string; customerId: string; customerEmail: string | null; ticket: TicketSummary }

export async function authorize(token: string | null, now = new Date()): Promise<Authorized | null> {
  if (!token) return null
  const pairing = await prisma.workbenchPairing.findUnique({
    where: { tokenHash: sha256(token) },
    include: { ticket: { include: { ...summaryInclude, customer: { select: { name: true, email: true, id: true } } } } },
  })
  if (!pairing || pairing.revokedAt || !pairing.tokenExpiresAt || pairing.tokenExpiresAt <= now) return null
  return {
    pairingId: pairing.id,
    ticketId: pairing.ticketId,
    customerId: pairing.ticket.customer.id,
    customerEmail: pairing.ticket.customer.email,
    ticket: toSummary(pairing.ticket),
  }
}

/** The JSON Workbench sends with its report (all optional except the lines). */
export type ReportSummary = { session?: string; technician?: string; startedAt?: string; endedAt?: string; lines: string[] }

export function parseReportSummary(raw: unknown): ReportSummary | null {
  if (typeof raw !== "string" || raw.length > 200_000) return null
  let v: unknown
  try {
    v = JSON.parse(raw)
  } catch {
    return null
  }
  if (!v || typeof v !== "object") return null
  const o = v as Record<string, unknown>
  if (!Array.isArray(o.lines) || !o.lines.every((l) => typeof l === "string")) return null
  const str = (x: unknown) => (typeof x === "string" && x.length <= 200 ? x : undefined)
  return {
    session: str(o.session),
    technician: str(o.technician),
    startedAt: str(o.startedAt),
    endedAt: str(o.endedAt),
    lines: (o.lines as string[]).slice(0, 500).map((l) => l.slice(0, 500)),
  }
}

/** The internal ticket note: what Workbench did, one line each. */
export function noteText(s: ReportSummary): string {
  const head = `Workbench session${s.session ? ` ${s.session}` : ""}${s.technician ? ` by ${s.technician}` : ""}: ${s.lines.length} item(s).`
  return [head, ...s.lines.map((l) => `• ${l}`)].join("\n")
}

/**
 * Store the report on the ticket (file + internal note) and end the session: the token
 * stops working, so a stolen token can post at most one report.
 */
export async function saveReport(auth: Authorized, html: Buffer, summary: ReportSummary, now = new Date()) {
  const name = `workbench-${now.toISOString().replace(/[:.]/g, "-")}.html`
  const dir = path.join(uploadsDir(), auth.ticketId)
  await mkdir(dir, { recursive: true })
  await writeFile(path.join(dir, name), html)
  const [file, note] = await prisma.$transaction([
    prisma.ticketFile.create({
      data: {
        ticketId: auth.ticketId,
        filename: `${auth.ticketId}/${name}`,
        label: `Workbench report${summary.session ? ` ${summary.session}` : ""}`,
        contentType: "text/html",
        size: html.length,
        source: "workbench",
      },
    }),
    prisma.ticketNote.create({ data: { ticketId: auth.ticketId, content: noteText(summary), isInternal: true } }),
    prisma.workbenchPairing.update({ where: { id: auth.pairingId }, data: { revokedAt: now } }),
  ])
  return { fileId: file.id, noteId: note.id }
}
