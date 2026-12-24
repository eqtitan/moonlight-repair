import { describe, it, expect } from "vitest"
import { parseCountInput, planCountFinish, summarizeCount, findPartByCode } from "./stock-count"

describe("parseCountInput", () => {
  it("whole numbers, or blank for not counted", () => {
    expect(parseCountInput(" 7 ")).toEqual({ ok: true, value: 7 })
    expect(parseCountInput("0")).toEqual({ ok: true, value: 0 })
    expect(parseCountInput("")).toEqual({ ok: true, value: null })
  })
  it("rejects negatives, decimals, words and absurd numbers", () => {
    for (const bad of ["-1", "2.5", "five", "1e3", "100001"]) expect(parseCountInput(bad).ok, bad).toBe(false)
  })
})

describe("planCountFinish", () => {
  it("applies counted − expected to stock as it is now", () => {
    const plan = planCountFinish([{ partId: "a", expectedQty: 0, countedQty: 5 }], new Map([["a", 0]]))
    expect(plan).toEqual([{ partId: "a", delta: 5, before: 0, after: 5, floored: false }])
  })
  it("a sale after counting isn't undone", () => {
    // Counted 5 when Moonlight had 3; one sold since (now 2): 2 + (5 − 3) = 4.
    const plan = planCountFinish([{ partId: "a", expectedQty: 3, countedQty: 5 }], new Map([["a", 2]]))
    expect(plan).toEqual([{ partId: "a", delta: 2, before: 2, after: 4, floored: false }])
  })
  it("matches and uncounted parts change nothing", () => {
    const plan = planCountFinish([{ partId: "a", expectedQty: 4, countedQty: 4 }], new Map([["a", 4], ["b", 9]]))
    expect(plan).toEqual([])
  })
  it("never goes below zero, and says so", () => {
    // Counted 0 when it had 3; 2 more were used since and stock was already 1.
    const plan = planCountFinish([{ partId: "a", expectedQty: 3, countedQty: 0 }], new Map([["a", 1]]))
    expect(plan).toEqual([{ partId: "a", delta: -1, before: 1, after: 0, floored: true }])
  })
  it("skips parts deleted since", () => {
    expect(planCountFinish([{ partId: "gone", expectedQty: 0, countedQty: 2 }], new Map())).toEqual([])
  })
})

describe("summarizeCount", () => {
  it("lists differences with cost value; counts what's left uncounted", () => {
    const s = summarizeCount(
      [
        { partId: "a", expectedQty: 0, countedQty: 3 },
        { partId: "b", expectedQty: 5, countedQty: 4 },
        { partId: "c", expectedQty: 2, countedQty: 2 },
      ],
      [{ id: "a", costPrice: 10.5 }, { id: "b", costPrice: 40 }, { id: "c", costPrice: 1 }],
      21,
    )
    expect(s.counted).toBe(3)
    expect(s.uncounted).toBe(18)
    expect(s.diffs.map((d) => [d.partId, d.diff, d.value])).toEqual([["a", 3, 31.5], ["b", -1, -40]])
    expect([s.unitsOver, s.unitsShort, s.netValue]).toEqual([3, 1, -8.5])
  })
})

describe("findPartByCode", () => {
  const parts = [
    { id: "1", sku: "BAT-01", name: "Laptop battery" },
    { id: "2", sku: null, name: "Thermal paste" },
  ]
  it("SKU first, ignoring case and surrounding spaces", () => {
    expect(findPartByCode(parts, "  bat-01 ")?.id).toBe("1")
  })
  it("falls back to the exact name", () => {
    expect(findPartByCode(parts, "thermal paste")?.id).toBe("2")
  })
  it("nothing for unknown or blank", () => {
    expect(findPartByCode(parts, "XYZ")).toBeNull()
    expect(findPartByCode(parts, "  ")).toBeNull()
  })
})
