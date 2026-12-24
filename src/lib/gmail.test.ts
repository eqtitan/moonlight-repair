import { afterEach, describe, expect, it, vi } from "vitest"
import {
  GMAIL_SCOPE, buildRaw, describeGmailError, describeTokenError, emailReady, gmailAuthUrl, gmailConnected,
  grantedSend, parsePastedAddress, sendViaGmail,
} from "./gmail"

const connected = { gmail_client_id: "id", gmail_client_secret: "secret", gmail_refresh_token: "v1:x" }
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
afterEach(() => vi.unstubAllGlobals())

describe("which way email goes out", () => {
  it("needs the client and a saved permission", () => {
    expect(gmailConnected(connected)).toBe(true)
    expect(gmailConnected({ ...connected, gmail_refresh_token: undefined })).toBe(false)
    expect(gmailConnected({ ...connected, gmail_client_secret: " " })).toBe(false)
  })
  it("is ready with either Gmail or SMTP", () => {
    expect(emailReady(connected)).toBe(true)
    expect(emailReady({ smtp_host: "h", smtp_user: "u", smtp_pass: "p" })).toBe(true)
    expect(emailReady({ smtp_host: "h", smtp_user: "u" })).toBe(false)
  })
})

describe("the Google address", () => {
  it("asks only to send mail and see the address, with PKCE and a lasting permission", () => {
    const p = new URL(gmailAuthUrl("https://accounts.google.com/x", { clientId: "id", state: "s", nonce: "n", verifier: "v" })).searchParams
    expect(p.get("scope")).toBe(`openid email ${GMAIL_SCOPE}`)
    expect(p.get("redirect_uri")).toBe("http://127.0.0.1:8976/")
    expect(p.get("access_type")).toBe("offline")
    expect(p.get("code_challenge_method")).toBe("S256")
    expect(p.get("code_challenge")).not.toBe("v")
  })
})

describe("parsePastedAddress", () => {
  const good = "http://127.0.0.1:8976/?state=abc&code=4%2F0Ab&scope=email"
  it("takes the code out, with or without http:// and spaces around it", () => {
    expect(parsePastedAddress(good, "abc")).toEqual({ ok: true, code: "4/0Ab" })
    expect(parsePastedAddress(`  ${good.slice(7)}\n`, "abc")).toEqual({ ok: true, code: "4/0Ab" })
  })
  it.each([
    ["another attempt", good, "xyz", /earlier try/],
    ["no attempt at all", "http://127.0.0.1:8976/?code=x&state=", "", /earlier try/],
    ["another site", "https://evil.example/?state=abc&code=x", "abc", /different page/],
    ["a refusal", "http://127.0.0.1:8976/?state=abc&error=access_denied", "abc", /refused/],
    ["a cut-off address", "http://127.0.0.1:8976/?state=abc", "abc", /missing/],
    ["not an address", "hello there", "abc", /isn't a web address/],
  ])("refuses %s", (_n, pasted, state, why) => {
    const r = parsePastedAddress(pasted, state)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(why)
  })
})

describe("grantedSend", () => {
  it("notices when the send permission was unticked", () => {
    expect(grantedSend(`openid ${GMAIL_SCOPE}`)).toBe(true)
    expect(grantedSend("openid email")).toBe(false)
    expect(grantedSend(undefined)).toBe(false)
  })
})

describe("errors in plain words", () => {
  it("explains token errors", () => {
    expect(describeTokenError(400, { error: "invalid_grant" }, [])).toMatch(/Connect Gmail again/)
    expect(describeTokenError(401, { error: "invalid_client" }, [])).toMatch(/client ID or secret/)
    expect(describeTokenError(400, { error: "x", error_description: "bad hunter22" }, ["hunter22"])).not.toContain("hunter22")
  })
  it("explains Gmail API errors", () => {
    expect(describeGmailError(403, { error: { message: "m", errors: [{ reason: "accessNotConfigured" }] } }, [])).toMatch(/Gmail API is switched off/)
    expect(describeGmailError(429, { error: { message: "slow" } }, [])).toMatch(/limit/)
    expect(describeGmailError(500, null, [])).toBe("Gmail said: HTTP 500")
  })
})

describe("buildRaw", () => {
  it("makes one email, and a line break in a subject or name can't add headers", async () => {
    const raw = Buffer.from(await buildRaw({ fromName: 'Bob\r\nBcc: x@evil.test', from: "shop@gmail.test", to: "c@x.test", subject: "Hi\r\nBcc: y@evil.test", html: "<p>Café</p>" }), "base64url").toString()
    const headers = raw.split("\r\n\r\n")[0]
    expect(headers).toMatch(/^To: c@x\.test$/m)
    expect(headers).toContain("<shop@gmail.test>")
    expect(headers).not.toMatch(/^Bcc:/im)
  })
})

describe("sendViaGmail", () => {
  const msg = { fromName: "Shop", to: "c@x.test", subject: "Hi", html: "<p>x</p>" }
  const account = (n: string) => ({ clientId: "id", clientSecret: "secret-value", refreshToken: `refresh-${n}`, address: "shop@gmail.test" })

  it("reuses the access token between emails", async () => {
    const f = vi.fn(async (url: string) => (url.includes("/token") ? json(200, { access_token: "tok1", expires_in: 3600 }) : json(200, { id: "1" })))
    vi.stubGlobal("fetch", f)
    expect(await sendViaGmail(account("a"), msg)).toEqual({ ok: true })
    expect(await sendViaGmail(account("a"), msg)).toEqual({ ok: true })
    expect(f.mock.calls.filter(([u]) => u.includes("/token"))).toHaveLength(1)
  })
  it("gets a new token once after a 401, then gives up", async () => {
    const f = vi.fn(async (url: string) => (url.includes("/token") ? json(200, { access_token: "tok2", expires_in: 3600 }) : json(401, { error: { message: "Invalid Credentials" } })))
    vi.stubGlobal("fetch", f)
    const r = await sendViaGmail(account("b"), msg)
    expect(r.ok).toBe(false)
    expect(f).toHaveBeenCalledTimes(4)
  })
  it("doesn't resend after a failure that might have gone through", async () => {
    const f = vi.fn(async (url: string) => (url.includes("/token") ? json(200, { access_token: "tok3", expires_in: 3600 }) : json(500, {})))
    vi.stubGlobal("fetch", f)
    expect((await sendViaGmail(account("c"), msg)).ok).toBe(false)
    expect(f).toHaveBeenCalledTimes(2)
  })
  it("says to connect again when the saved permission can't be read", async () => {
    const f = vi.fn()
    vi.stubGlobal("fetch", f)
    const r = await sendViaGmail({ ...account("d"), refreshToken: "" }, msg)
    expect(!r.ok && r.error).toMatch(/Connect Gmail again/)
    expect(f).not.toHaveBeenCalled()
  })
})
