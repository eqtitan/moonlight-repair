import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { unlink } from "fs/promises"
import path from "path"
import { apiAuth } from "@/lib/api-auth"

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; photoId: string }> }
) {
  const auth = await apiAuth()
  if (auth instanceof NextResponse) return auth
  const { id: ticketId, photoId } = await params

  const photo = await prisma.ticketPhoto.findFirst({ where: { id: photoId, ticketId } })
  if (!photo) return NextResponse.json({ error: "Not found" }, { status: 404 })

  await prisma.ticketPhoto.delete({ where: { id: photoId } })

  try {
    await unlink(path.join("/data/uploads", photo.filename))
  } catch {
    // File already gone — don't error
  }

  return NextResponse.json({ success: true })
}
