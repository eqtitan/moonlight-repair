import { describe, it, expect } from "vitest"
import { csvCell, toCsv } from "./csv"

describe("csvCell", () => {
  it("passes through plain values", () => {
    expect(csvCell("hello")).toBe("hello")
    expect(csvCell(42)).toBe("42")
  })
  it("blanks null/undefined", () => {
    expect(csvCell(null)).toBe("")
    expect(csvCell(undefined)).toBe("")
  })
  it("quotes commas, quotes, and newlines", () => {
    expect(csvCell("a,b")).toBe('"a,b"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"')
  })
})

describe("formula injection", () => {
  it("neutralizes cells a spreadsheet would run as formulas", () => {
    expect(csvCell("=1+1")).toBe("'=1+1")
    expect(csvCell("+SUM(A1)")).toBe("'+SUM(A1)")
    expect(csvCell("@cmd")).toBe("'@cmd")
    expect(csvCell("-2+3")).toBe("'-2+3")
    expect(csvCell("\t=x")).toBe("'\t=x")
    // still quoted when it needs to be
    expect(csvCell('=HYPERLINK("http://evil.test","click")')).toBe('"\'=HYPERLINK(""http://evil.test"",""click"")"')
  })
  it("leaves plain numbers alone, including negatives", () => {
    expect(csvCell("-12.50")).toBe("-12.50")
    expect(csvCell("12.50")).toBe("12.50")
    expect(csvCell(-3)).toBe("-3")
  })
  it("leaves ordinary text alone", () => {
    expect(csvCell("Pat Lee")).toBe("Pat Lee")
    expect(csvCell("a=b")).toBe("a=b")
  })
})

describe("toCsv", () => {
  it("builds header + rows", () => {
    const csv = toCsv(["A", "B"], [["1", "2"], ["x,y", "z"]])
    expect(csv).toBe('A,B\n1,2\n"x,y",z')
  })
})
