import { NextRequest, NextResponse } from "next/server"
import { readFile } from "fs/promises"
import path from "path"
import { apiAuth } from "@/lib/api-auth"
import { prisma } from "@/lib/prisma"
import { uploadsDir } from "@/lib/workbench"

// GET a ticket file (signed-in staff). HTML reports are shown in a sandbox with
// scripts, forms and plugins off, so a report can never run code in Moonlight.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  const auth = await apiAuth()
  if (auth instanceof NextResponse) return auth
  const { id, fileId } = await params
  const file = await prisma.ticketFile.findFirst({ where: { id: fileId, ticketId: id } })
  if (!file) return new NextResponse("Not found", { status: 404 })
  try {
    const data = await readFile(path.join(uploadsDir(), file.filename))
    return new NextResponse(data, {
      headers: {
        "Content-Type": file.contentType === "text/html" ? "text/html; charset=utf-8" : "application/octet-stream",
        "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    })
  } catch {
    return new NextResponse("Not found", { status: 404 })
  }
}
