import { prisma } from "@/lib/prisma"

export type SourceOption = { id: string; name: string }

/** Active sources for a dropdown, plus `keepId` (a customer's current answer) even if it was retired. */
export async function referralSourceOptions(keepId?: string | null): Promise<SourceOption[]> {
  return prisma.referralSource.findMany({
    where: keepId ? { OR: [{ active: true }, { id: keepId }] } : { active: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true },
  })
}

/**
 * Read a submitted source id. Returns undefined when the form didn't include
 * the field (leave the customer's answer alone), null for "not asked", or the
 * id when it names a real source.
 */
export async function readReferralSourceId(formData: FormData, field: string): Promise<string | null | undefined> {
  const raw = formData.get(field)
  if (raw === null) return undefined
  const id = String(raw).trim()
  if (!id) return null
  const found = await prisma.referralSource.findUnique({ where: { id }, select: { id: true } })
  return found ? found.id : null
}
