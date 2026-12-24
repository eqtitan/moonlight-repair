import { prisma } from "@/lib/prisma"
import { TIME_ZONE_KEY, effectiveTimeZone } from "@/lib/time-zone"

// The TZ the process started with. Kept on globalThis because instrumentation
// and server actions load separate copies of this module, and a later copy
// must not mistake an already-applied zone for the original.
const store = globalThis as unknown as { moonlightOriginalTZ?: string }
if (store.moonlightOriginalTZ === undefined) store.moonlightOriginalTZ = process.env.TZ ?? ""

/** The server's own zone: what applies when no zone is saved. */
export function serverTimeZone(): string {
  return effectiveTimeZone(null, store.moonlightOriginalTZ)
}

/** Put a saved zone into effect. Node re-reads TZ when it is assigned. */
export function applyTimeZone(saved: string | null | undefined) {
  // Always assign: deleting TZ does not reset Node's cached zone.
  process.env.TZ = effectiveTimeZone(saved, store.moonlightOriginalTZ)
}

export async function applySavedTimeZone() {
  const row = await prisma.setting.findUnique({ where: { key: TIME_ZONE_KEY } })
  applyTimeZone(row?.value)
}
