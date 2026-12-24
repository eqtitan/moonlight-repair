import { prisma } from "@/lib/prisma"
import { getSettings } from "@/lib/settings"
import { publicUrl, linksArePublic } from "@/lib/public-url"
import { SETUP_HIDDEN_KEY, type SetupFacts } from "@/lib/setup-checklist"
import { REMINDERS_ENABLED_KEY } from "@/lib/reminder-send"

/** What the "Getting set up" checklist needs, from data Moonlight already keeps. */
export async function loadSetupFacts(): Promise<{ facts: SetupFacts; hidden: boolean }> {
  const [staffWithoutPassword, emailTest, smsTest, finishedCount, s] = await Promise.all([
    prisma.technician.count({ where: { active: true, passwordHash: null } }),
    prisma.auditLog.findFirst({ where: { action: "settings.test_email", detail: { startsWith: "sent to" } }, select: { id: true } }),
    prisma.auditLog.findFirst({ where: { action: "settings.test_sms", detail: { startsWith: "sent to" } }, select: { id: true } }),
    prisma.stockCount.count({ where: { status: "FINISHED" } }),
    getSettings(["square_access_token", "square_location_id", "square_webhook_key", REMINDERS_ENABLED_KEY, SETUP_HIDDEN_KEY, "pcrt_imported_at"]),
  ])
  return {
    hidden: s[SETUP_HIDDEN_KEY] === "true",
    facts: {
      staffWithoutPassword,
      emailTestSent: !!emailTest,
      smsTestSent: !!smsTest,
      stockCounted: finishedCount > 0,
      pcrtImported: !!s.pcrt_imported_at,
      linksPublic: linksArePublic(publicUrl()),
      squareReady: !!(s.square_access_token && s.square_location_id && s.square_webhook_key),
      remindersEnabled: s[REMINDERS_ENABLED_KEY] === "true",
    },
  }
}
