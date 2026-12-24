import { describe, it, expect } from "vitest"
import { publicUrl, linksArePublic } from "./public-url"

describe("publicUrl", () => {
  it("prefers PUBLIC_URL over NEXTAUTH_URL", () => {
    expect(publicUrl({ PUBLIC_URL: "https://status.example.com", NEXTAUTH_URL: "http://192.168.1.10:7070" }))
      .toBe("https://status.example.com")
  })
  it("falls back to NEXTAUTH_URL when PUBLIC_URL is unset or blank", () => {
    expect(publicUrl({ NEXTAUTH_URL: "http://192.168.1.10:7070" })).toBe("http://192.168.1.10:7070")
    expect(publicUrl({ PUBLIC_URL: "  ", NEXTAUTH_URL: "http://192.168.1.10:7070" })).toBe("http://192.168.1.10:7070")
  })
  it("drops trailing slashes so paths join cleanly", () => {
    expect(publicUrl({ PUBLIC_URL: "https://status.example.com//" })).toBe("https://status.example.com")
  })
  it("is empty when neither is set", () => {
    expect(publicUrl({})).toBe("")
  })
})

describe("linksArePublic", () => {
  it("is true only for https on a public host name", () => {
    expect(linksArePublic("https://status.example.com")).toBe(true)
  })
  it("is false for the shop-network addresses", () => {
    for (const url of ["http://192.168.1.10:7070", "https://192.168.1.10", "http://status.example.com", "https://localhost:3000", "https://tower.local", "https://tower", "https://[::1]", ""]) {
      expect(linksArePublic(url), url).toBe(false)
    }
  })
})
