import { describe, it, expect } from "vitest"
import { parseCommonProblems, serializeCommonProblems, appendProblem } from "./common-problems"

describe("common problems setting", () => {
  it("round-trips and cleans the list", () => {
    const raw = serializeCommonProblems([
      { name: " No power ", public: true },
      { name: "no POWER", public: false },
      { name: "", public: true },
      { name: "Virus /  pop-ups", public: false },
    ])
    expect(parseCommonProblems(raw)).toEqual([
      { name: "No power", public: true },
      { name: "Virus / pop-ups", public: false },
    ])
  })
  it("ignores missing or malformed settings", () => {
    expect(parseCommonProblems(null)).toEqual([])
    expect(parseCommonProblems("not json")).toEqual([])
    expect(parseCommonProblems('{"name":"x"}')).toEqual([])
    expect(parseCommonProblems('[1, null, {"name":"Slow","public":"yes"}]')).toEqual([{ name: "Slow", public: false }])
  })
})

describe("appendProblem", () => {
  it("adds one per line and doesn't repeat", () => {
    expect(appendProblem("", "No power")).toBe("No power")
    expect(appendProblem("Dropped it\n", "Cracked screen")).toBe("Dropped it\nCracked screen")
    expect(appendProblem("cracked screen", "Cracked screen")).toBe("cracked screen")
  })
})
