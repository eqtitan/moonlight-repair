import { randomInt } from "crypto"

// No 0/O or 1/I so codes read cleanly over the phone.
const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

// The ticket code is also the secret in the customer's public status link,
// so it must be unguessable: 10 characters from a CSPRNG (32^10 ≈ 1.1e15,
// ~50 bits) instead of the old 6 from Math.random (~1e9). Grouped 5-5 so it
// stays readable. Older 6-character codes keep working; they're just looked up.
export function generateTicketCode(): string {
  let body = ""
  for (let i = 0; i < 10; i++) body += CHARS[randomInt(CHARS.length)]
  return `TKT-${body.slice(0, 5)}-${body.slice(5)}`
}
