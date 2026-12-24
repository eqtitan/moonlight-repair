import { describe, it, expect } from "vitest"
import { quoteBreakdown } from "./quote"

const battery = { qty: 1, unitPrice: 89, taxable: true }
const labor = { qty: 1, unitPrice: 60, taxable: true }

describe("quoteBreakdown", () => {
  it("doesn't count a quote that matches its lines twice", () => {
    const b = quoteBreakdown([battery, labor], 149, 9.25)
    expect(b).toMatchObject({ quote: 149, linesSubtotal: 149, labor: 0, subtotal: 149, tax: 13.78, total: 162.78 })
  })
  it("uses the line total when no quote was set", () => {
    expect(quoteBreakdown([battery, labor], null, 9.25)).toMatchObject({ quote: 149, labor: 0, total: 162.78 })
  })
  it("treats quote beyond the lines as labor, and taxes it", () => {
    const b = quoteBreakdown([battery], 149, 10)
    expect(b).toMatchObject({ linesSubtotal: 89, labor: 60, subtotal: 149, tax: 14.9, total: 163.9 })
  })
  it("is all labor when there are no lines", () => {
    expect(quoteBreakdown([], 120, 0)).toMatchObject({ quote: 120, labor: 120, subtotal: 120, total: 120 })
  })
  it("has no quote when there are neither lines nor a stored quote", () => {
    expect(quoteBreakdown([], null, 9.25)).toMatchObject({ quote: null, subtotal: 0, total: 0 })
  })
  it("doesn't tax non-taxable lines", () => {
    const b = quoteBreakdown([{ qty: 2, unitPrice: 50, taxable: false }, labor], null, 10)
    expect(b).toMatchObject({ subtotal: 160, tax: 6, total: 166 })
  })
  it("flags a stored quote below the lines and prices from the lines", () => {
    const b = quoteBreakdown([battery, labor], 100, 0)
    expect(b).toMatchObject({ quoteBelowLines: true, labor: 0, subtotal: 149 })
  })
})
