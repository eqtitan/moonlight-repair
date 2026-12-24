import { describe, it, expect } from "vitest"
import { setupChecklist, remindersReady, type SetupFacts } from "./setup-checklist"

const fresh: SetupFacts = {
  staffWithoutPassword: 2, emailTestSent: false, smsTestSent: false, stockCounted: false,
  pcrtImported: false, linksPublic: false, squareReady: false, remindersEnabled: false,
}
const done = (f: SetupFacts) => setupChecklist(f).filter((i) => i.done).map((i) => i.key)

describe("setup checklist", () => {
  it("a fresh shop has nothing done, seven items, each with a link and a hint", () => {
    const items = setupChecklist(fresh)
    expect(items.map((i) => i.key)).toEqual(["staff", "email", "sms", "stock", "import", "public", "square"])
    expect(done(fresh)).toEqual([])
    expect(items.every((i) => i.href.startsWith("/") && i.hint.length > 0)).toBe(true)
    expect(items[0].hint).toContain("2 staff accounts have no password")
  })
  it("each fact ticks its own item", () => {
    expect(done({ ...fresh, staffWithoutPassword: 0 })).toEqual(["staff"])
    expect(done({ ...fresh, emailTestSent: true, smsTestSent: true })).toEqual(["email", "sms"])
    expect(done({ ...fresh, stockCounted: true, pcrtImported: true })).toEqual(["stock", "import"])
    expect(done({ ...fresh, linksPublic: true, squareReady: true })).toEqual(["public", "square"])
  })
  it("one staff account reads naturally", () => {
    expect(setupChecklist({ ...fresh, staffWithoutPassword: 1 })[0].hint).toContain("1 staff account has no password")
  })
  it("suggests reminders once messages work and only while they're off", () => {
    expect(remindersReady(fresh)).toBe(false)
    expect(remindersReady({ ...fresh, smsTestSent: true })).toBe(true)
    expect(remindersReady({ ...fresh, emailTestSent: true, remindersEnabled: true })).toBe(false)
  })
})
