import type { Instrumentation } from "next"

// Put the shop's saved time zone into effect before the first request.
export async function register() {
  // Node only: Prisma can't run in the Edge runtime.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    try {
      const { applySavedTimeZone } = await import("@/lib/apply-time-zone")
      await applySavedTimeZone()
    } catch (err) {
      // Never stop startup: the server's own zone stays in effect.
      console.error("Could not apply the saved time zone:", err)
    }
  }
}

// Catch-all for errors thrown in server components, route handlers, and server
// actions that aren't otherwise handled. Persists to ErrorLog for the admin UI.
export const onRequestError: Instrumentation.onRequestError = async (err, request) => {
  // Prisma (better-sqlite3, node:url) can't run in the Edge runtime — only
  // persist from the node runtime. Edge errors fall back to default logging.
  if (process.env.NEXT_RUNTIME !== "nodejs") return
  try {
    const { logError } = await import("@/lib/error-log")
    const ctx = `${request.method ?? ""} ${request.path ?? ""}`.trim() || "request"
    await logError(ctx, err)
  } catch {
    // swallow — never let instrumentation break a request
  }
}
