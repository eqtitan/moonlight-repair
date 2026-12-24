// When a ticket's parts come out of inventory.
//
// Parts are taken from stock when the repair starts (In Repair) and stay taken
// through Ready and Closed. Before that, a line on a ticket is only a quote:
// adding it reserves nothing, so quoting a part you still have to order is
// fine, and a declined quote leaves inventory untouched. Each TicketPart's
// `stockCommitted` flag records whether its stock has been taken, so removing
// a line returns stock only if it was actually taken.
const COMMITTED = ["IN_REPAIR", "READY", "CLOSED"]

export function stockCommittedAt(status: string): boolean {
  return COMMITTED.includes(status)
}

/** Moving a ticket from `from` to `to` takes the uncommitted lines' stock. */
export function commitsStock(from: string, to: string): boolean {
  return !stockCommittedAt(from) && stockCommittedAt(to)
}

/** Only physical parts carry stock; services and one-off lines don't. */
export function tracksStock(kind: string): boolean {
  return kind === "PART"
}
