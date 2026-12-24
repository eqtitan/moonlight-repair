import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { writeFile, mkdir } from "fs/promises"
import path from "path"
import { randomUUID } from "crypto"
import { apiAuth } from "@/lib/api-auth"

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await apiAuth()
  if (auth instanceof NextResponse) return auth
  const { id: ticketId } = await params

  const ticket = await prisma.ticket.findUnique({ where: { id: ticketId } })
  if (!ticket) return NextResponse.json({ error: "Ticket not found" }, { status: 404 })

  const formData = await req.formData()
  const file = formData.get("file") as File | null
  const label = (formData.get("label") as string)?.trim() || null

  if (!file || file.size === 0) return NextResponse.json({ error: "No file provided" }, { status: 400 })

  const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"]
  if (!allowedTypes.includes(file.type)) {
    return NextResponse.json({ error: "Only JPG, PNG, WebP, or GIF allowed" }, { status: 400 })
  }

  const ext = file.name.split(".").pop()?.toLowerCase() ?? "jpg"
  const filename = `${randomUUID()}.${ext}`
  const uploadDir = path.join("/data/uploads", ticketId)
  await mkdir(uploadDir, { recursive: true })
  await writeFile(path.join(uploadDir, filename), Buffer.from(await file.arrayBuffer()))

  const photo = await prisma.ticketPhoto.create({
    data: { ticketId, filename: `${ticketId}/${filename}`, label },
  })

  return NextResponse.json({ success: true, photo })
}
