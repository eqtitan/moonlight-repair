import { describe, it, expect } from "vitest"
import { buildTicketChecklistItems, parseChecklistItemLines } from "./checklist"

describe("buildTicketChecklistItems", () => {
  it("copies label + sortOrder and defaults checked/note", () => {
    const items = buildTicketChecklistItems([
      { label: "Check charging port", sortOrder: 0 },
      { label: "Check camera", sortOrder: 1 },
    ])
    expect(items).toEqual([
      { label: "Check charging port", sortOrder: 0, checked: false, note: null },
      { label: "Check camera", sortOrder: 1, checked: false, note: null },
    ])
  })

  it("sorts by sortOrder regardless of input order", () => {
    const items = buildTicketChecklistItems([
      { label: "Second", sortOrder: 1 },
      { label: "First", sortOrder: 0 },
    ])
    expect(items.map((i) => i.label)).toEqual(["First", "Second"])
  })

  it("returns empty array for empty template", () => {
    expect(buildTicketChecklistItems([])).toEqual([])
  })

  it("does not mutate the input array", () => {
    const input = [
      { label: "B", sortOrder: 1 },
      { label: "A", sortOrder: 0 },
    ]
    buildTicketChecklistItems(input)
    expect(input[0].label).toBe("B")
  })
})

describe("parseChecklistItemLines", () => {
  it("splits on newlines, trims, and drops blanks", () => {
    const result = parseChecklistItemLines("Check charging port\n\n  Check camera  \nCheck speaker\n")
    expect(result).toEqual([
      { label: "Check charging port", sortOrder: 0 },
      { label: "Check camera", sortOrder: 1 },
      { label: "Check speaker", sortOrder: 2 },
    ])
  })

  it("returns empty array for blank input", () => {
    expect(parseChecklistItemLines("")).toEqual([])
    expect(parseChecklistItemLines("   \n  \n")).toEqual([])
  })
})
