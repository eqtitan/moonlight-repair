import { describe, expect, it } from "vitest"
import { squareLinkKey } from "./square"

describe("squareLinkKey", () => {
  it("is the same for a double click and different for every new link", () => {
    expect(squareLinkKey("inv", 0, 6555)).toBe(squareLinkKey("inv", 0, 6555))
    expect(squareLinkKey("inv", 1, 6555)).not.toBe(squareLinkKey("inv", 0, 6555))
    expect(squareLinkKey("inv", 0, 3000)).not.toBe(squareLinkKey("inv", 0, 6555))
  })
})
