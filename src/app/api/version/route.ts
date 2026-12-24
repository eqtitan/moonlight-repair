import { NextResponse } from "next/server"
import { getBuildInfo } from "@/lib/build-info"

// Non-sensitive build metadata — no auth required, matches other public
// routes like /api/webhooks/* and /api/cron/* (see src/lib/public-paths.ts).
export async function GET() {
  return NextResponse.json(getBuildInfo())
}
