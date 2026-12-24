import { NextRequest, NextResponse } from "next/server"
import { readFile } from "fs/promises"
import path from "path"
import { apiAuth } from "@/lib/api-auth"

const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const auth = await apiAuth()
  if (auth instanceof NextResponse) return auth
  const { path: segments } = await params
  // Prevent traversal: no "..", no separators or NULs smuggled inside a segment.
  if (segments.some((s) => s.includes("..") || /[\\/\0]/.test(s))) {
    return new NextResponse("Forbidden", { status: 403 })
  }

  const filePath = path.join("/data/uploads", ...segments)
  // This route only serves ticket photos. Anything else under /data/uploads
  // (reports, stray files) is never returned from here.
  const ext = filePath.split(".").pop()?.toLowerCase() ?? ""
  const contentType = MIME[ext]
  if (!contentType) return new NextResponse("Not found", { status: 404 })
  try {
    const data = await readFile(filePath)
    return new NextResponse(data, { headers: { "Content-Type": contentType, "Cache-Control": "private, max-age=31536000" } })
  } catch {
    return new NextResponse("Not found", { status: 404 })
  }
}
