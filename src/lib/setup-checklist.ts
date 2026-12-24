// "Getting set up" checklist on the owner's dashboard. Pure rules over facts
// Moonlight already has, so it needs no table of its own.

export type SetupFacts = {
  staffWithoutPassword: number
  emailTestSent: boolean
  smsTestSent: boolean
  stockCounted: boolean
  pcrtImported: boolean
  linksPublic: boolean
  squareReady: boolean
  remindersEnabled: boolean
}

export type SetupItem = { key: string; label: string; done: boolean; href: string; hint: string }

export const SETUP_HIDDEN_KEY = "setup_checklist_hidden"

export function setupChecklist(f: SetupFacts): SetupItem[] {
  return [
    {
      key: "staff",
      label: "Staff can sign in",
      done: f.staffWithoutPassword === 0,
      href: "/settings",
      hint: f.staffWithoutPassword === 0
        ? "Every staff account has a password."
        : `${f.staffWithoutPassword} staff account${f.staffWithoutPassword === 1 ? " has" : "s have"} no password yet: Settings → Team → Set password.`,
    },
    {
      key: "email",
      label: "Email works",
      done: f.emailTestSent,
      href: "/settings",
      hint: f.emailTestSent ? "A test email went out." : "Settings → Integrations: connect Gmail (or save SMTP settings), then Send test email.",
    },
    {
      key: "sms",
      label: "Texts work",
      done: f.smsTestSent,
      href: "/settings",
      hint: f.smsTestSent ? "A test text went out." : "Settings → Integrations: enter your Twilio details, save, then Send test text.",
    },
    {
      key: "stock",
      label: "Stock counted",
      done: f.stockCounted,
      href: "/inventory/count",
      hint: f.stockCounted ? "A stock count is finished." : "Count what's on the shelves so stock and low-stock alerts are right.",
    },
    {
      key: "import",
      label: "Old customers brought in",
      done: f.pcrtImported,
      href: "/customers",
      hint: f.pcrtImported ? "PC Repair Tracker customers and repairs are imported." : "Old PC Repair Tracker customers come in with a script on the server (see docs/pcrt-import.md; it isn't a button).",
    },
    {
      key: "public",
      label: "Customers can open their links",
      done: f.linksPublic,
      href: "/settings",
      hint: f.linksPublic ? "Status and quote links work from customers' phones." : "Needs a public https:// address (PUBLIC_URL, see README_UNRAID.md); links only work inside the shop until then.",
    },
    {
      key: "square",
      label: "Card payments",
      done: f.squareReady,
      href: "/settings",
      hint: f.squareReady ? "Square is connected." : "Settings → Integrations → Square: access token, location and webhook signature key.",
    },
  ]
}

/** Shown once email or texts work and reminders are still off. */
export function remindersReady(f: SetupFacts): boolean {
  return (f.emailTestSent || f.smsTestSent) && !f.remindersEnabled
}
