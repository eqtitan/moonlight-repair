import { NextRequest, NextResponse } from "next/server"
import { authorize, bearerToken, workbenchEnabled } from "@/lib/workbench"

// GET → the summary of the ticket this token belongs to.
export async function GET(req: NextRequest) {
  if (!(await workbenchEnabled())) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const auth = await authorize(bearerToken(req.headers.get("authorization")))
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  return NextResponse.json({ ticket: auth.ticket })
}
