import { describe, it, expect } from "vitest"
import { cleanSourceNames, planReferralSourceSync, summarizeBySource } from "./referral-sources"

describe("cleanSourceNames", () => {
  it("trims, drops blanks and case-insensitive duplicates, keeps order", () => {
    expect(cleanSourceNames(" Google \n\nfacebook\nGOOGLE\nYelp")).toEqual(["Google", "facebook", "Yelp"])
  })
})

describe("planReferralSourceSync", () => {
  const existing = [
    { id: "g", name: "Google", active: true, sortOrder: 10 },
    { id: "f", name: "Facebook", active: true, sortOrder: 20 },
    { id: "s", name: "Sign", active: false, sortOrder: 50 },
  ]

  it("does nothing when the list is unchanged", () => {
    expect(planReferralSourceSync(existing, ["Google", "Facebook"])).toEqual({ create: [], update: [] })
  })

  it("creates new names and deactivates removed ones", () => {
    const p = planReferralSourceSync(existing, ["Google", "Yelp"])
    expect(p.create).toEqual([{ name: "Yelp", sortOrder: 20 }])
    expect(p.update).toEqual([{ id: "f", active: false, sortOrder: 20 }])
  })

  it("reactivates a removed name instead of duplicating it, matching case-insensitively", () => {
    const p = planReferralSourceSync(existing, ["sign", "Google", "Facebook"])
    expect(p.create).toEqual([])
    expect(p.update).toContainEqual({ id: "s", active: true, sortOrder: 10 })
    expect(p.update).toContainEqual({ id: "g", active: true, sortOrder: 20 })
  })
})

describe("summarizeBySource", () => {
  it("counts customers and revenue per source, unanswered as Not asked", () => {
    const rows = summarizeBySource([
      { sourceName: "Google", paid: 100.1 },
      { sourceName: "Google", paid: 50.2 },
      { sourceName: null, paid: 0 },
      { sourceName: "Facebook", paid: 300 },
    ])
    expect(rows).toEqual([
      { name: "Google", customers: 2, revenue: 150.3 },
      { name: "Facebook", customers: 1, revenue: 300 },
      { name: "Not asked", customers: 1, revenue: 0 },
    ])
  })
})
