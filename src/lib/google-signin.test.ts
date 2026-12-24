import { describe, it, expect, beforeAll } from "vitest"
import { generateKeyPair, SignJWT } from "jose"
import {
  verifyIdToken, matchAccount, googleConfig, googleEndpoints, newFlow, pkceChallenge,
  authorizationUrl, redirectUri, GOOGLE_ERRORS,
} from "./google-signin"
import { isPublic } from "./public-paths"
import { CREDENTIAL_KEYS, SECRET_KEYS, maskSecrets } from "./integration-settings"

const CLIENT = "client-123.apps.googleusercontent.com"
const ISS = ["https://accounts.google.com", "accounts.google.com"]
let keys: Awaited<ReturnType<typeof generateKeyPair>>
let otherKeys: Awaited<ReturnType<typeof generateKeyPair>>

beforeAll(async () => {
  keys = await generateKeyPair("RS256")
  otherKeys = await generateKeyPair("RS256")
})

function token(claims: Record<string, unknown>, opts: { key?: CryptoKey; exp?: string; iss?: string; aud?: string } = {}) {
  return new SignJWT({ email: "Staff@Example.com", email_verified: true, nonce: "n-1", ...claims })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(opts.iss ?? "https://accounts.google.com")
    .setAudience(opts.aud ?? CLIENT)
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? "5m")
    .sign(opts.key ?? keys.privateKey)
}
const check = (t: string, nonce = "n-1") => verifyIdToken(t, { keys: keys.publicKey, issuers: ISS, clientId: CLIENT, nonce })

describe("Google ID token checks", () => {
  it("accepts a good token and lower-cases the email", async () => {
    expect(await check(await token({}))).toEqual({ ok: true, email: "staff@example.com" })
  })
  it("Google's short issuer form is accepted too", async () => {
    expect((await check(await token({}, { iss: "accounts.google.com" }))).ok).toBe(true)
  })
  it("rejects another client's token, a foreign issuer, an expired token and a forged signature", async () => {
    expect((await check(await token({}, { aud: "someone-else" }))).ok).toBe(false)
    expect((await check(await token({}, { iss: "https://evil.example" }))).ok).toBe(false)
    expect((await check(await token({}, { exp: "-10m" }))).ok).toBe(false)
    expect((await check(await token({}, { key: otherKeys.privateKey }))).ok).toBe(false)
  })
  it("rejects a token from a different sign-in attempt (nonce)", async () => {
    expect(await check(await token({}), "n-other")).toEqual({ ok: false, reason: "nonce mismatch" })
  })
  it("rejects an unverified or missing email", async () => {
    expect(await check(await token({ email_verified: false }))).toEqual({ ok: false, reason: "email not verified" })
    expect(await check(await token({ email: "" }))).toEqual({ ok: false, reason: "no email" })
  })
})

describe("who a Google email is", () => {
  const staff = [
    { id: "t1", name: "Mia", email: "Mia@Shop.com", role: "MANAGER", active: true },
    { id: "t2", name: "Old", email: "old@shop.com", role: "TECH", active: false },
    { id: "t3", name: "NoEmail", email: null, role: "TECH", active: true },
  ]
  it("the owner email signs in as the owner", () => {
    expect(matchAccount("Owner@Gmail.com", "owner@gmail.com", staff)).toEqual({ kind: "owner" })
  })
  it("an active staff email signs in as that staff member, ignoring case", () => {
    expect(matchAccount("mia@shop.com", "owner@gmail.com", staff)).toEqual({ kind: "staff", id: "t1", name: "Mia", role: "MANAGER" })
  })
  it("inactive staff, unknown emails and a blank owner email get nobody", () => {
    expect(matchAccount("old@shop.com", "", staff)).toEqual({ kind: "none" })
    expect(matchAccount("stranger@gmail.com", "", staff)).toEqual({ kind: "none" })
    expect(matchAccount("", "", staff)).toEqual({ kind: "none" })
  })
})

describe("configuration", () => {
  it("is off unless switched on AND both client values are saved", () => {
    expect(googleConfig({}).enabled).toBe(false)
    expect(googleConfig({ google_signin_enabled: "true", google_client_id: CLIENT }).enabled).toBe(false)
    const on = googleConfig({ google_signin_enabled: "true", google_client_id: CLIENT, google_client_secret: "s", google_require_for_staff: "true", google_owner_email: " Me@Gmail.com " })
    expect(on).toMatchObject({ enabled: true, requireForStaff: true, ownerEmail: "me@gmail.com" })
  })
  it("'staff must use Google' never applies while Google sign-in is off", () => {
    expect(googleConfig({ google_require_for_staff: "true" }).requireForStaff).toBe(false)
  })
  it("real Google endpoints unless the test environment overrides them", () => {
    expect(googleEndpoints({}).tokenUrl).toBe("https://oauth2.googleapis.com/token")
    expect(googleEndpoints({ GOOGLE_OIDC_ISSUER: "http://localhost:3101" }).issuers).toEqual(["http://localhost:3101"])
  })
  it("the client secret is owner-only and never sent to the browser", () => {
    expect(CREDENTIAL_KEYS).toContain("google_client_secret")
    expect(SECRET_KEYS).toContain("google_client_secret")
    expect(maskSecrets({ google_client_secret: "GOCSPX-x" })).toMatchObject({ google_client_secret: "", google_client_secret__set: "true" })
  })
  it("the sign-in addresses are reachable without a session", () => {
    expect(isPublic("/api/auth/google/start")).toBe(true)
    expect(isPublic("/api/auth/google/callback")).toBe(true)
    expect(isPublic("/api/auth/googlex")).toBe(false)
  })
})

describe("the trip to Google", () => {
  it("PKCE challenge is the S256 of the verifier", () => {
    // RFC 7636 appendix B example.
    expect(pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
  })
  it("every attempt gets fresh secrets", () => {
    const a = newFlow(), b = newFlow()
    expect(a.state).not.toBe(b.state)
    expect(a.nonce).not.toBe(b.nonce)
    expect(a.challenge).toBe(pkceChallenge(a.verifier))
  })
  it("the Google URL asks only for openid + email, with state, nonce and S256", () => {
    const u = new URL(authorizationUrl("https://accounts.google.com/o/oauth2/v2/auth", { clientId: CLIENT, redirectUri: redirectUri("https://moonlight.example.com/"), state: "s", nonce: "n", challenge: "c" }))
    expect(Object.fromEntries(u.searchParams)).toMatchObject({
      client_id: CLIENT, redirect_uri: "https://moonlight.example.com/api/auth/google/callback", response_type: "code",
      scope: "openid email", state: "s", nonce: "n", code_challenge: "c", code_challenge_method: "S256",
    })
  })
  it("every error code has a plain message", () => {
    for (const k of ["unknown", "denied", "expired", "failed", "busy", "nopassword"]) expect(GOOGLE_ERRORS[k]).toBeTruthy()
  })
})
