import { prisma } from "@/lib/prisma"

export async function getSetting(key: string): Promise<string | null> {
  const row = await prisma.setting.findUnique({ where: { key } })
  return row?.value ?? null
}

export async function setSetting(key: string, value: string) {
  await prisma.setting.upsert({
    where: { key },
    update: { value },
    create: { key, value },
  })
}

export async function getSettings(keys: string[]): Promise<Record<string, string>> {
  const rows = await prisma.setting.findMany({ where: { key: { in: keys } } })
  return Object.fromEntries(rows.map((r) => [r.key, r.value]))
}

export async function getBusinessInfo() {
  const settings = await getSettings([
    "business_name",
    "business_phone",
    "business_email",
    "business_address",
  ])
  return {
    name: settings.business_name ?? "Moonlight",
    phone: settings.business_phone ?? "",
    email: settings.business_email ?? "",
    address: settings.business_address ?? "",
  }
}
