import { prisma } from "@/lib/prisma"

/**
 * Persist an error so it's visible in the admin UI instead of vanishing into
 * container logs. Never throws — logging must not break the caller.
 */
export async function logError(context: string, err: unknown) {
  try {
    const message = err instanceof Error ? err.message : String(err)
    const stack = err instanceof Error ? err.stack ?? null : null
    await prisma.errorLog.create({ data: { context, message, stack } })
  } catch (e) {
    console.error("Failed to write ErrorLog:", e)
  }
}
