import { type NextRequest, NextResponse } from "next/server"
import { jwtVerify } from "jose"
import { isPublic } from "@/lib/public-paths"

function getSecret() {
  const secret = process.env.JWT_SECRET
  if (!secret) return null
  return new TextEncoder().encode(secret)
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (isPublic(pathname)) return NextResponse.next()

  const token = request.cookies.get("bench_session")?.value
  if (!token) {
    return NextResponse.redirect(new URL("/login", request.url))
  }

  const secret = getSecret()
  if (!secret) return NextResponse.redirect(new URL("/login", request.url))

  try {
    await jwtVerify(token, secret)
    return NextResponse.next()
  } catch {
    return NextResponse.redirect(new URL("/login", request.url))
  }
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
}
