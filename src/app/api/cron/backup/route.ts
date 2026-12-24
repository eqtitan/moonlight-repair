import { NextRequest, NextResponse } from "next/server"
import { safeEqual } from "@/lib/secure-compare"
import { runBackup } from "@/lib/backup"

export async function GET(request: NextRequest) {
  const configured = process.env.CRON_SECRET
  if (!configured) {
    console.error("CRON_SECRET is not set — backup endpoint is disabled")
    return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 500 })
  }
  const secret = request.headers.get("x-cron-secret")
  if (!safeEqual(secret ?? "", configured)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  const result = await runBackup()
  return NextResponse.json(result)
}
