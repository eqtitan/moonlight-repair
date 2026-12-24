import { describe, it, expect } from "vitest"
import { depositRemaining, planDepositApplication, parseDepositAmount } from "./deposits"

const dep = (id: string, amount: number, appliedAmount = 0, refundedAmount = 0) => ({ id, amount, appliedAmount, refundedAmount })

describe("depositRemaining", () => {
  it("subtracts applied and refunded amounts", () => {
    expect(depositRemaining(dep("a", 100, 30, 20))).toBe(50)
  })
  it("never goes below zero", () => {
    expect(depositRemaining(dep("a", 50, 60))).toBe(0)
  })
  it("rounds to cents", () => {
    expect(depositRemaining(dep("a", 0.3, 0.1))).toBe(0.2)
  })
})

describe("planDepositApplication", () => {
  it("applies a deposit smaller than the invoice in full", () => {
    const r = planDepositApplication(200, 0, [dep("a", 50)])
    expect(r.applications).toEqual([{ depositId: "a", amount: 50 }])
    expect(r.totalApplied).toBe(50)
    expect(r.leftover).toBe(0)
  })

  it("caps a deposit larger than the invoice and leaves the rest open", () => {
    const r = planDepositApplication(80, 0, [dep("a", 100)])
    expect(r.applications).toEqual([{ depositId: "a", amount: 80 }])
    expect(r.leftover).toBe(20)
  })

  it("applies several deposits oldest first until the balance is covered", () => {
    const r = planDepositApplication(120, 0, [dep("a", 50), dep("b", 50), dep("c", 50)])
    expect(r.applications).toEqual([
      { depositId: "a", amount: 50 },
      { depositId: "b", amount: 50 },
      { depositId: "c", amount: 20 },
    ])
    expect(r.totalApplied).toBe(120)
    expect(r.leftover).toBe(30)
  })

  it("only uses what is left of a partly applied or refunded deposit", () => {
    const r = planDepositApplication(500, 0, [dep("a", 100, 40, 10)])
    expect(r.applications).toEqual([{ depositId: "a", amount: 50 }])
  })

  it("counts payments already on the invoice", () => {
    const r = planDepositApplication(100, 90, [dep("a", 50)])
    expect(r.applications).toEqual([{ depositId: "a", amount: 10 }])
    expect(r.leftover).toBe(40)
  })

  it("applies nothing to a paid or zero invoice", () => {
    expect(planDepositApplication(100, 100, [dep("a", 50)]).applications).toEqual([])
    expect(planDepositApplication(0, 0, [dep("a", 50)]).leftover).toBe(50)
  })

  it("avoids float drift on cents", () => {
    const r = planDepositApplication(0.3, 0, [dep("a", 0.1), dep("b", 0.2)])
    expect(r.totalApplied).toBe(0.3)
    expect(r.leftover).toBe(0)
  })
})

describe("parseDepositAmount", () => {
  it("accepts plain and formatted amounts", () => {
    expect(parseDepositAmount("50")).toBe(50)
    expect(parseDepositAmount("$1,250.50")).toBe(1250.5)
    expect(parseDepositAmount(25)).toBe(25)
  })
  it("rejects zero, negative, junk and absurd amounts", () => {
    for (const bad of ["0", "-5", "abc", "", null, undefined, "100000"]) {
      expect(parseDepositAmount(bad)).toBeNull()
    }
  })
})
