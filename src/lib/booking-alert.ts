import { escapeHtml, safeHref } from "@/lib/html"

export type BookingDetails = {
  name: string
  phone: string
  email: string | null
  serviceType: string
  notes: string | null
  date: string // YYYY-MM-DD
  time: string // HH:MM
}

/**
 * The email that tells the shop about a new online booking. Everything comes
 * from a public form, so all of it is escaped. `staffUrl` is where staff open
 * Moonlight, not the public address.
 */
export function buildBookingAlert(b: BookingDetails, staffUrl: string): { subject: string; body: string } {
  const row = (label: string, value: string | null) =>
    value ? `<tr><td>${label}</td><td>${escapeHtml(value).replace(/\n/g, "<br>")}</td></tr>` : ""
  const href = safeHref(`${staffUrl}/appointments`)
  return {
    // One line, so nothing typed on the form can add mail headers.
    subject: `New booking: ${b.name}, ${b.date} at ${b.time}`.replace(/\s+/g, " ").slice(0, 200),
    body: `<p>Someone booked online. It needs confirming.</p><table cellpadding="4"><tbody>${row("Name", b.name)}${row("Phone", b.phone)}${row("Email", b.email)}${row("Device", b.serviceType)}${row("When", `${b.date} at ${b.time}`)}${row("Notes", b.notes)}</tbody></table>${href ? `<p><a href="${href}">Open appointments</a></p>` : ""}`,
  }
}
