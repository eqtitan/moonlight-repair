import { getSettings } from "@/lib/settings"
import { SettingsClient } from "./settings-client"
import { prisma } from "@/lib/prisma"
import { parseLabelTemplate } from "@/lib/label"
import { requirePageRole } from "@/lib/auth"
import { maskSecrets } from "@/lib/integration-settings"
import { publicUrl, linksArePublic } from "@/lib/public-url"
import { timeZoneOptions } from "@/lib/time-zone"
import { serverTimeZone } from "@/lib/apply-time-zone"
import { redirectUri } from "@/lib/google-signin"
import { GMAIL_KEYS, gmailConnected } from "@/lib/gmail"

export default async function SettingsPage() {
  const user = await requirePageRole("MANAGER")
  const [settings, technicians, referralSources, benches] = await Promise.all([
    getSettings([
      "business_name",
      "business_phone",
      "business_email",
      "business_address",
      "square_access_token",
      "square_location_id",
      "square_webhook_key",
      "twilio_account_sid",
      "twilio_auth_token",
      "twilio_from_number",
      "google_maps_api_key",
      "tax_rate_default",
      "time_zone",
      "warranty_days_default",
      "workbench_api_enabled",
      "working_hours_start",
      "working_hours_end",
      "working_days",
      ...Object.values(GMAIL_KEYS),
      "smtp_host",
      "smtp_port",
      "smtp_user",
      "smtp_pass",
      "smtp_from",
      "google_signin_enabled",
      "google_client_id",
      "google_client_secret",
      "google_owner_email",
      "google_require_for_staff",
      "intake_terms",
      "common_problems",
      "intake_terms_version",
      "device_types",
      "condition_notes",
      "label_template",
      "review_request_enabled",
      "review_link_url",
    ]),
    prisma.technician.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.referralSource.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { name: true } }),
    prisma.bench.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { name: true, color: true } }),
  ])

  const labelTemplate = parseLabelTemplate(settings.label_template)

  const techList = technicians.map((t) => ({
    id: t.id,
    name: t.name,
    email: t.email,
    active: t.active,
    role: t.role,
    hasPassword: !!t.passwordHash,
  }))

  // Secret values never leave the server; the form only learns whether each is set.
  const gmailOn = gmailConnected(settings)
  delete settings[GMAIL_KEYS.refreshToken]
  return (
    <SettingsClient
      settings={maskSecrets(settings)}
      technicians={techList}
      labelTemplate={labelTemplate}
      gmailConnected={gmailOn}
      isAdmin={user.role === "ADMIN"}
      squareWebhookUrl={`${publicUrl()}/api/webhooks/square`}
      customerLinkUrl={publicUrl()}
      googleRedirectUri={redirectUri(process.env.NEXTAUTH_URL ?? "")}
      customerLinksPublic={linksArePublic(publicUrl())}
      referralSources={referralSources.map((r) => r.name)}
      benches={benches}
      timeZones={timeZoneOptions(settings.time_zone)}
      serverTimeZone={serverTimeZone()}
    />
  )
}
