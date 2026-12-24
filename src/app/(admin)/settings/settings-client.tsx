"use client"

import { useState, useTransition, Fragment } from "react"
import { Segmented } from "@/components/segmented"
import { ListEditor } from "@/components/list-editor"
import { CommonProblemsEditor } from "@/components/common-problems-editor"
import { BenchesEditor } from "@/components/benches-editor"
import { parseCommonProblems } from "@/lib/common-problems"
import { LabelTemplateEditor } from "@/components/label-template-editor"
import type { LabelTemplate } from "@/lib/label"
import { saveBusinessInfoAction, saveIntegrationAction, changePasswordAction, addTechnicianAction, toggleTechnicianAction, deleteTechnicianAction, setTechnicianPasswordAction, saveIntakeTermsAction, saveIntakeConfigAction, saveReviewRequestConfigAction, sendTestEmailAction, sendTestSmsAction } from "./actions"
import { TestSend } from "@/components/test-send"
import { GmailConnect } from "./gmail-connect"
import { WorkbenchSwitch } from "./workbench-switch"

function splitLines(v?: string): string[] {
  return (v ?? "").split("\n").map((s) => s.trim()).filter(Boolean)
}

type Tab = "business" | "integrations" | "team" | "forms" | "label" | "reviews" | "security"

const TABS: { id: Tab; label: string }[] = [
  { id: "business", label: "Business Info" },
  { id: "integrations", label: "Integrations" },
  { id: "team", label: "Team" },
  { id: "forms", label: "Forms" },
  { id: "label", label: "Label" },
  { id: "reviews", label: "Reviews" },
  { id: "security", label: "Security" },
]

type Technician = { id: string; name: string; email: string | null; active: boolean; role: string; hasPassword: boolean }

function FormField({
  label,
  name,
  defaultValue,
  type = "text",
  placeholder,
  hint,
  min,
  max,
  step,
}: {
  label: string
  name: string
  defaultValue?: string
  type?: string
  placeholder?: string
  hint?: string
  min?: number
  max?: number
  step?: number
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-zinc-400 mb-1">{label}</label>
      <input
        name={name}
        type={type}
        defaultValue={defaultValue}
        placeholder={placeholder}
        min={min}
        max={max}
        step={step}
        className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent text-sm"
      />
      {hint && <p className="text-xs text-zinc-600 mt-1">{hint}</p>}
    </div>
  )
}

function SaveButton({ pending, label = "Save changes" }: { pending: boolean; label?: string }) {
  return (
    <button
      type="submit"
      disabled={pending}
      className="px-4 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"
    >
      {pending ? "Saving…" : label}
    </button>
  )
}

function IntegrationSection({
  title,
  children,
  guide,
}: {
  title: string
  children: React.ReactNode
  guide: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
      <h3 className="text-sm font-semibold text-zinc-200 mb-3">{title}</h3>
      <div className="space-y-3">{children}</div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="mt-3 text-xs text-violet-400 hover:text-violet-300"
      >
        {open ? "Hide setup guide ▲" : "Setup guide ▼"}
      </button>
      {open && <div className="mt-3 text-xs text-zinc-400 space-y-1 bg-zinc-800/50 rounded-lg p-3">{guide}</div>}
    </div>
  )
}

export function SettingsClient({
  settings,
  technicians: initialTechs,
  labelTemplate,
  gmailConnected,
  isAdmin,
  squareWebhookUrl,
  customerLinkUrl,
  customerLinksPublic,
  googleRedirectUri,
  referralSources,
  benches, timeZones, serverTimeZone,
}: {
  settings: Record<string, string>
  technicians: Technician[]
  labelTemplate: LabelTemplate
  gmailConnected: boolean
  isAdmin: boolean
  squareWebhookUrl: string
  customerLinkUrl: string
  customerLinksPublic: boolean
  googleRedirectUri: string
  referralSources: string[]
  benches: { name: string; color: string }[]
  timeZones: string[]
  serverTimeZone: string
}) {
  // Secrets arrive blank (see maskSecrets); say whether one is already saved.
  const secretHint = (key: string, fallback: string) =>
    settings[`${key}__set`] ? "Saved — leave blank to keep" : fallback
  // Security tab is the owner's own password; managers don't get it.
  const tabs = isAdmin ? TABS : TABS.filter((t) => t.id !== "security")
  const [tab, setTab] = useState<Tab>("business")
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null)
  const [technicians, setTechnicians] = useState<Technician[]>(initialTechs)
  const [newTechName, setNewTechName] = useState("")
  const [newTechEmail, setNewTechEmail] = useState("")
  const [newTechRole, setNewTechRole] = useState("TECH")
  const [pwTechId, setPwTechId] = useState<string | null>(null)
  const [pwValue, setPwValue] = useState("")

  function handleAction(
    action: (fd: FormData) => Promise<{ success?: boolean; error?: string }>
  ) {
    return (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault()
      const fd = new FormData(e.currentTarget)
      startTransition(async () => {
        const result = await action(fd)
        if (result.error) setMessage({ type: "error", text: result.error })
        else setMessage({ type: "success", text: "Saved successfully" })
        setTimeout(() => setMessage(null), 3000)
      })
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold text-white">Settings</h1>

      <div className="flex gap-1 bg-zinc-900 border border-zinc-800 rounded-xl p-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex-1 px-3 py-1.5 text-sm font-medium rounded-lg transition-colors ${
              tab === t.id ? "bg-zinc-700 text-white" : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {message && (
        <div
          className={`text-sm px-3 py-2 rounded-lg border ${
            message.type === "success"
              ? "bg-emerald-950/40 border-emerald-800 text-emerald-300"
              : "bg-red-950/40 border-red-800 text-red-300"
          }`}
        >
          {message.text}
        </div>
      )}

      {tab === "business" && (
        <form onSubmit={handleAction(saveBusinessInfoAction)} className="space-y-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
            <FormField label="Business name" name="business_name" defaultValue={settings.business_name} />
            <FormField label="Phone" name="business_phone" defaultValue={settings.business_phone} placeholder="(555) 123-4567" />
            <FormField label="Email" name="business_email" defaultValue={settings.business_email} type="email" placeholder="you@example.com" />
            <FormField label="Address" name="business_address" defaultValue={settings.business_address} placeholder="123 Main St, City, ST 12345" hint="Used as center point for customer heatmap" />
          </div>
          <SaveButton pending={pending} />
        </form>
      )}

      {tab === "integrations" && (
        <form onSubmit={handleAction(saveIntegrationAction)} className="space-y-4">
          {!isAdmin && (
            <p className="text-sm text-zinc-400 bg-zinc-900 border border-zinc-800 rounded-xl p-4">
              Payment, email, SMS and maps accounts can only be changed by the owner login.
            </p>
          )}
          {isAdmin && (<>
          <WorkbenchSwitch on={settings.workbench_api_enabled === "true"} />
          <div data-testid="customer-links" className={`text-sm rounded-xl p-4 border ${customerLinksPublic ? "bg-zinc-900 border-zinc-800 text-zinc-300" : "bg-amber-950/30 border-amber-900/60 text-amber-200"}`}>
            <p>Customer links in texts and emails point to <code className="text-xs">{customerLinkUrl || "(not set)"}</code>{customerLinksPublic ? "." : " (shop network only)."}</p>
            {!customerLinksPublic && (
              <p className="text-xs mt-1 opacity-80">Customers can&rsquo;t open status or quote links from their phones until Moonlight has a public address (PUBLIC_URL). Test messages work either way.</p>
            )}
          </div>
          <IntegrationSection
            title="Square Payments"
            guide={
              <>
                <p>1. Go to <strong>developer.squareup.com</strong> → create an app</p>
                <p>2. Copy your <strong>Access Token</strong> and <strong>Location ID</strong></p>
                <p>3. For webhook verification: Webhooks → add endpoint URL <code>{squareWebhookUrl}</code> → copy the <strong>Signature Key</strong></p>
                <p>4. Paste all three below and save</p>
                <p>5. Test: create an invoice and click &ldquo;Generate Square Link&rdquo;</p>
              </>
            }
          >
            <FormField label="Access Token" name="square_access_token" defaultValue={settings.square_access_token} type="password" placeholder={secretHint("square_access_token", "EAAAlxxxxxx…")} />
            <FormField label="Location ID" name="square_location_id" defaultValue={settings.square_location_id} placeholder="LBTxxxxxx" />
            <FormField label="Webhook Signature Key" name="square_webhook_key" defaultValue={settings.square_webhook_key} type="password" placeholder={secretHint("square_webhook_key", "Signature key from Square webhook config")} />
          </IntegrationSection>

          <IntegrationSection
            title="Email with Gmail"
            guide={
              <>
                <p>Sends status updates, quotes, receipts and booking alerts from your Gmail account. Moonlight can only send; it can&rsquo;t read your mail, and no Gmail password is stored.</p>
                <p>1. At <strong>console.cloud.google.com</strong>, create a project, then find <strong>Gmail API</strong> and enable it</p>
                <p>2. Open <strong>Google Auth Platform</strong> and fill in the app name and your email. Audience: <strong>External</strong> (or Internal with Google Workspace)</p>
                <p>3. External only: under Audience, press <strong>Publish app</strong>. While it says Testing, Google ends the connection after 7 days</p>
                <p>4. Under Clients, create a client of type <strong>Desktop app</strong> and copy its ID and secret here</p>
                <p>5. Save, press Connect Gmail, then send a test</p>
              </>
            }
          >
            <FormField label="Gmail client ID" name="gmail_client_id" defaultValue={settings.gmail_client_id} placeholder="1234-abc.apps.googleusercontent.com" />
            <FormField label="Gmail client secret" name="gmail_client_secret" defaultValue={settings.gmail_client_secret} type="password" placeholder={secretHint("gmail_client_secret", "GOCSPX-…")} />
            <GmailConnect address={settings.gmail_address ?? ""} connected={gmailConnected} clientSaved={!!(settings.gmail_client_id && settings.gmail_client_secret__set)} />
          </IntegrationSection>

          <IntegrationSection
            title="Email (SMTP)"
            guide={
              <>
                <p>Send automatic email notifications on ticket status changes.</p>
                <p>1. <strong>Gmail:</strong> Use an App Password (Google Account → Security → App passwords)</p>
                <p>2. Set host <code>smtp.gmail.com</code>, port <code>587</code>, user = your Gmail address</p>
                <p>3. Any SMTP provider works (SendGrid, Mailgun, Fastmail, etc.)</p>
              </>
            }
          >
            {gmailConnected && <p className="text-xs text-zinc-500">Not used while Gmail is connected above.</p>}
            <div className="grid grid-cols-2 gap-3">
              <FormField label="SMTP Host" name="smtp_host" defaultValue={settings.smtp_host} placeholder="smtp.gmail.com" />
              <FormField label="Port" name="smtp_port" defaultValue={settings.smtp_port} placeholder="587" />
            </div>
            <FormField label="Username" name="smtp_user" defaultValue={settings.smtp_user} placeholder="you@gmail.com" />
            <FormField label="Password / App Password" name="smtp_pass" defaultValue={settings.smtp_pass} type="password" placeholder={secretHint("smtp_pass", "••••••••")} />
            <FormField label="From address" name="smtp_from" defaultValue={settings.smtp_from} placeholder="Your Shop &lt;you@gmail.com&gt;" />
            <TestSend
              kind="email"
              defaultTo={settings.business_email ?? ""}
              configured={gmailConnected || !!(settings.smtp_host && settings.smtp_user && settings.smtp_pass__set)}
              send={sendTestEmailAction}
            />
          </IntegrationSection>

          <IntegrationSection
            title="Twilio SMS"
            guide={
              <>
                <p>1. Sign up at <strong>twilio.com</strong></p>
                <p>2. From Console Dashboard, copy <strong>Account SID</strong> and <strong>Auth Token</strong></p>
                <p>3. Buy a phone number (~$1/mo) and copy it</p>
                <p>4. Enable SMS opt-in on individual customer records</p>
              </>
            }
          >
            <FormField label="Account SID" name="twilio_account_sid" defaultValue={settings.twilio_account_sid} placeholder="ACxxxxxx" />
            <FormField label="Auth Token" name="twilio_auth_token" defaultValue={settings.twilio_auth_token} type="password" placeholder={secretHint("twilio_auth_token", "Your auth token")} />
            <FormField label="From Phone Number" name="twilio_from_number" defaultValue={settings.twilio_from_number} placeholder="+15551234567" />
            <TestSend
              kind="sms"
              defaultTo={settings.business_phone ?? ""}
              configured={!!(settings.twilio_account_sid && settings.twilio_auth_token__set && settings.twilio_from_number)}
              send={sendTestSmsAction}
            />
          </IntegrationSection>

          <IntegrationSection
            title="Google sign-in (staff)"
            guide={
              <>
                <p>Lets the owner and staff sign in with their Google account. Only emails already in Moonlight get in: the owner email below, and staff accounts under Team (they also need a password set). Passwords keep working.</p>
                <p>1. <strong>console.cloud.google.com</strong> → new project → APIs &amp; Services → OAuth consent screen (Internal for Google Workspace, otherwise External → Testing, and add your staff as test users).</p>
                <p>2. Credentials → Create credentials → OAuth client ID → <strong>Web application</strong>.</p>
                <p>3. Authorized redirect URI: <code>{googleRedirectUri}</code></p>
                <p>4. Paste the Client ID and Client secret here, save, then switch it on.</p>
                {!googleRedirectUri.startsWith("https://") && (
                  <p className="text-amber-300">Google only accepts an https:// address on a real domain, so this needs Moonlight&rsquo;s HTTPS address first; it won&rsquo;t work at {googleRedirectUri.replace(/\/api\/auth\/google\/callback$/, "")}.</p>
                )}
              </>
            }
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="google_signin_enabled" className="block text-sm font-medium text-zinc-400 mb-1">Google sign-in</label>
                <select id="google_signin_enabled" name="google_signin_enabled" defaultValue={settings.google_signin_enabled === "true" ? "true" : "false"} className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm">
                  <option value="false">Off</option>
                  <option value="true">On</option>
                </select>
              </div>
              <div>
                <label htmlFor="google_require_for_staff" className="block text-sm font-medium text-zinc-400 mb-1">Staff passwords</label>
                <select id="google_require_for_staff" name="google_require_for_staff" defaultValue={settings.google_require_for_staff === "true" ? "true" : "false"} className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm">
                  <option value="false">Allowed</option>
                  <option value="true">Off: staff must use Google</option>
                </select>
              </div>
            </div>
            <FormField label="Client ID" name="google_client_id" defaultValue={settings.google_client_id} placeholder="1234-abc.apps.googleusercontent.com" />
            <FormField label="Client secret" name="google_client_secret" defaultValue={settings.google_client_secret} type="password" placeholder={secretHint("google_client_secret", "GOCSPX-…")} />
            <FormField label="Owner's Google email" name="google_owner_email" defaultValue={settings.google_owner_email} type="email" placeholder="you@gmail.com" hint="Signs in as the owner. The owner password always keeps working." />
          </IntegrationSection>

          <IntegrationSection
            title="Google Maps"
            guide={
              <>
                <p>1. Go to <strong>console.cloud.google.com</strong> → create a project</p>
                <p>2. Enable <strong>Maps JavaScript API</strong> and <strong>Geocoding API</strong></p>
                <p>3. Create an API key, restrict it to your server IP</p>
                <p>4. Paste it below — the heatmap will appear on Analytics</p>
              </>
            }
          >
            <FormField label="API Key" name="google_maps_api_key" defaultValue={settings.google_maps_api_key} type="password" placeholder={secretHint("google_maps_api_key", "AIzaxxxxxxx")} />
          </IntegrationSection>
          </>)}

          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
            <h3 className="text-sm font-semibold text-zinc-200">Defaults</h3>
            <FormField label="Default tax rate (%)" name="tax_rate_default" defaultValue={settings.tax_rate_default ?? "0"} type="number" min={0} max={100} step={0.001} hint="Applied to new invoices. Can be overridden per invoice. Use 0 if you don't charge sales tax." />
            <div>
              <label htmlFor="time_zone" className="block text-sm font-medium text-zinc-400 mb-1">Time zone</label>
              <select
                id="time_zone"
                name="time_zone"
                defaultValue={settings.time_zone ?? ""}
                className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent text-sm"
              >
                <option value="">Use the server&apos;s time zone ({serverTimeZone})</option>
                {timeZones.map((zone) => (
                  <option key={zone} value={zone}>{zone}</option>
                ))}
              </select>
              <p className="text-xs text-zinc-600 mt-1">Sets what counts as &quot;today&quot; and the times shown on records.</p>
            </div>
            <FormField label="Default warranty (days)" name="warranty_days_default" defaultValue={settings.warranty_days_default ?? "0"} type="number" hint="Applied to new tickets. Expiry is stamped when the ticket is closed. 0 = no warranty." />
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Working hours start" name="working_hours_start" defaultValue={settings.working_hours_start ?? "09:00"} type="time" />
              <FormField label="Working hours end" name="working_hours_end" defaultValue={settings.working_hours_end ?? "17:00"} type="time" />
            </div>
          </div>

          <SaveButton pending={pending} />
        </form>
      )}

      {tab === "team" && (
        <div className="space-y-4">
          {/* Add tech form */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-semibold text-zinc-200">Add Technician</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Name *</label>
                <input
                  value={newTechName}
                  onChange={(e) => setNewTechName(e.target.value)}
                  placeholder="Jane Doe"
                  className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-500 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Email (needed for login)</label>
                <input
                  type="email"
                  value={newTechEmail}
                  onChange={(e) => setNewTechEmail(e.target.value)}
                  placeholder="jane@example.com"
                  className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-500 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Role</label>
              <Segmented
                value={newTechRole}
                onChange={setNewTechRole}
                options={
                  isAdmin
                    ? [{ value: "TECH", label: "Technician" }, { value: "MANAGER", label: "Manager" }]
                    : [{ value: "TECH", label: "Technician" }]
                }
              />
            </div>
            <button
              type="button"
              disabled={pending || !newTechName.trim()}
              onClick={() => {
                const fd = new FormData()
                fd.set("name", newTechName)
                fd.set("email", newTechEmail)
                fd.set("role", newTechRole)
                startTransition(async () => {
                  const r = await addTechnicianAction(fd)
                  if (r.error) {
                    setMessage({ type: "error", text: r.error })
                  } else {
                    setTechnicians((prev) => [
                      ...prev,
                      { id: Date.now().toString(), name: newTechName, email: newTechEmail || null, active: true, role: newTechRole, hasPassword: false },
                    ])
                    setNewTechName("")
                    setNewTechEmail("")
                    setNewTechRole("TECH")
                  }
                })
              }}
              className="px-4 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"
            >
              {pending ? "Adding…" : "Add technician"}
            </button>
            <p className="text-xs text-zinc-600">Technicians with an email + password can sign in at the login page. Managers can see all tickets; technicians see their own.</p>
          </div>

          {/* Tech list */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
            {technicians.length === 0 ? (
              <p className="py-8 text-center text-zinc-500 text-sm">No technicians yet</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-800">
                    <th className="text-left px-4 py-3 text-zinc-400 font-medium">Name</th>
                    <th className="text-left px-4 py-3 text-zinc-400 font-medium">Email</th>
                    <th className="text-left px-4 py-3 text-zinc-400 font-medium">Role</th>
                    <th className="text-left px-4 py-3 text-zinc-400 font-medium">Login</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {technicians.map((tech) => (
                    <Fragment key={tech.id}>
                      <tr className={tech.active ? "" : "opacity-50"}>
                        <td className="px-4 py-3 text-white font-medium">{tech.name}</td>
                        <td className="px-4 py-3 text-zinc-400">{tech.email ?? "—"}</td>
                        <td className="px-4 py-3">
                          <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-zinc-800 text-zinc-400">
                            {tech.role === "MANAGER" ? "Manager" : "Technician"}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {tech.hasPassword ? (
                            <span className="text-xs text-emerald-400">Enabled</span>
                          ) : (
                            <span className="text-xs text-zinc-600">{tech.active ? "No password" : "Inactive"}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={pending || !tech.email}
                              title={!tech.email ? "Add an email first" : ""}
                              onClick={() => { setPwTechId(pwTechId === tech.id ? null : tech.id); setPwValue("") }}
                              className="text-xs text-violet-400 hover:text-violet-300 disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              {tech.hasPassword ? "Reset password" : "Set password"}
                            </button>
                            <button
                              type="button"
                              disabled={pending}
                              onClick={() => startTransition(async () => {
                                await toggleTechnicianAction(tech.id, !tech.active)
                                setTechnicians((prev) => prev.map((t) => t.id === tech.id ? { ...t, active: !t.active } : t))
                              })}
                              className="text-xs text-violet-400 hover:text-violet-300"
                            >
                              {tech.active ? "Deactivate" : "Reactivate"}
                            </button>
                            <button
                              type="button"
                              disabled={pending}
                              onClick={() => {
                                if (!confirm(`Remove ${tech.name}? Their tickets will be unassigned.`)) return
                                startTransition(async () => {
                                  await deleteTechnicianAction(tech.id)
                                  setTechnicians((prev) => prev.filter((t) => t.id !== tech.id))
                                })
                              }}
                              className="text-xs text-red-400 hover:text-red-300"
                            >
                              Remove
                            </button>
                          </div>
                        </td>
                      </tr>
                      {pwTechId === tech.id && (
                        <tr className="bg-zinc-800/40">
                          <td colSpan={5} className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <input
                                type="password"
                                value={pwValue}
                                onChange={(e) => setPwValue(e.target.value)}
                                placeholder="New password (min 8 chars)"
                                className="flex-1 px-3 py-1.5 bg-zinc-900 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                              />
                              <button
                                type="button"
                                disabled={pending || pwValue.length < 8}
                                onClick={() => startTransition(async () => {
                                  const r = await setTechnicianPasswordAction(tech.id, pwValue)
                                  if (r.error) {
                                    setMessage({ type: "error", text: r.error })
                                  } else {
                                    setMessage({ type: "success", text: `Password set for ${tech.name}` })
                                    setTechnicians((prev) => prev.map((t) => t.id === tech.id ? { ...t, hasPassword: true } : t))
                                    setPwTechId(null); setPwValue("")
                                  }
                                  setTimeout(() => setMessage(null), 3000)
                                })}
                                className="px-3 py-1.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs font-medium rounded-lg"
                              >
                                Save
                              </button>
                              <button type="button" onClick={() => { setPwTechId(null); setPwValue("") }}
                                className="px-3 py-1.5 bg-zinc-800 text-zinc-400 text-xs rounded-lg">Cancel</button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {tab === "forms" && (
        <div className="space-y-6">
          <form onSubmit={handleAction(saveIntakeConfigAction)} className="space-y-4">
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-semibold text-zinc-200">Device types</h3>
              <p className="text-xs text-zinc-500">Shown as pills on the intake and booking forms. Remove any your shop doesn&apos;t service.</p>
              <ListEditor name="device_types" defaultValue={splitLines(settings.device_types)} placeholder="Add a device type…" />
            </div>
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-semibold text-zinc-200">Quick condition notes</h3>
              <p className="text-xs text-zinc-500">Tappable chips at intake that insert into the condition notes. Add or remove to fit your shop.</p>
              <ListEditor name="condition_notes" defaultValue={splitLines(settings.condition_notes)} placeholder="Add a condition note…" />
            </div>
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-semibold text-zinc-200">Common problems</h3>
              <p className="text-xs text-zinc-500">Tappable chips at intake that fill in the issue. Turn on 🌐 to also offer one on the public booking form.</p>
              <CommonProblemsEditor name="common_problems" defaultValue={parseCommonProblems(settings.common_problems)} />
            </div>
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-semibold text-zinc-200">How did you hear about us?</h3>
              <p className="text-xs text-zinc-500">Choices for new customers at intake and on the booking form. Reports show customers and revenue for each. Removing one hides it; customers who picked it keep their answer.</p>
              <ListEditor name="referral_sources" defaultValue={referralSources} placeholder="Add a source…" />
            </div>
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-semibold text-zinc-200">Benches &amp; shelves</h3>
              <p className="text-xs text-zinc-500">Where a machine can be: set on each ticket under Location, and used to filter the tickets list. Click a dot to change its colour. Removing one hides it; tickets already there keep it.</p>
              <BenchesEditor name="benches" defaultValue={benches} />
            </div>
            <SaveButton pending={pending} label="Save intake config" />
          </form>

          <form onSubmit={handleAction(saveIntakeTermsAction)} className="space-y-4">
          <input type="hidden" name="intake_terms_version" value={settings.intake_terms_version ?? "1"} />
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-200">Intake / Repair Authorization Terms</h3>
              <span className="text-xs text-zinc-600">v{settings.intake_terms_version ?? "1"}</span>
            </div>
            <p className="text-xs text-amber-400/80 bg-amber-950/20 border border-amber-800/40 rounded-lg px-3 py-2">
              ⚠ This is a starter draft — have a local attorney review the wording before relying on it. Editing and saving bumps the version; new tickets record the version the customer signed.
            </p>
            <textarea
              name="intake_terms"
              rows={18}
              defaultValue={settings.intake_terms ?? ""}
              className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-xs font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
            <p className="text-xs text-zinc-600">This text prints on the Work Authorization form (Ticket → Print authorization) for the customer to sign.</p>
          </div>
          <SaveButton pending={pending} label="Save terms" />
          </form>
        </div>
      )}

      {tab === "label" && (
        <div className="space-y-3">
          <p className="text-sm text-zinc-400">Choose which fields appear on the device label and your default size. Saved as your shop template and applied when printing a device tag.</p>
          <LabelTemplateEditor
            initial={labelTemplate}
            businessName={settings.business_name ?? "Moonlight"}
            businessPhone={settings.business_phone ?? ""}
            businessAddress={settings.business_address ?? ""}
            businessEmail={settings.business_email ?? ""}
          />
        </div>
      )}

      {tab === "reviews" && (
        <form onSubmit={handleAction(saveReviewRequestConfigAction)} className="space-y-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
            <h3 className="text-sm font-semibold text-zinc-200">Automated Review Requests</h3>
            <p className="text-xs text-zinc-500">
              When a ticket is closed, automatically ask the customer (by SMS and/or email, respecting their contact preferences) to leave a Google review. Sent once per ticket — reopening and re-closing won&apos;t ask again.
            </p>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                name="review_request_enabled"
                defaultChecked={settings.review_request_enabled === "true"}
                className="w-4 h-4 rounded accent-violet-500"
              />
              <span className="text-sm text-zinc-300">Enable review requests on ticket close</span>
            </label>
            <FormField
              label="Google review link"
              name="review_link_url"
              defaultValue={settings.review_link_url}
              placeholder="https://g.page/r/xxxxxxxxxxxx/review"
              hint="Find this in Google Business Profile → Ask for reviews → Share review form."
            />
          </div>
          <SaveButton pending={pending} label="Save review settings" />
        </form>
      )}

      {tab === "security" && (
        <form onSubmit={handleAction(changePasswordAction)} className="space-y-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
            <FormField label="Current password" name="current" type="password" />
            <FormField label="New password" name="password" type="password" hint="At least 8 characters" />
            <FormField label="Confirm new password" name="confirm" type="password" />
          </div>
          <SaveButton pending={pending} label="Change password" />
        </form>
      )}
    </div>
  )
}
