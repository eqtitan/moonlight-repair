import { NextResponse } from "next/server"
import { destroySession } from "@/lib/auth"

export async function POST() {
  await destroySession()
  return NextResponse.redirect(new URL("/login", process.env.NEXTAUTH_URL ?? "http://localhost:7070"))
}
