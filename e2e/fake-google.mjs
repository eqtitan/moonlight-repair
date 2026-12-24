// A stand-in for Google's sign-in endpoints, for the end-to-end tests only.
// It speaks the same OpenID Connect flow (authorization code + PKCE): a page
// where the test "picks" a Google account, a token endpoint that checks the
// client secret, redirect URI and PKCE verifier, and a JWKS with the key its
// ID tokens are signed with. Never used outside `npm run test:e2e`.
import http from "node:http"
import { createHash, randomBytes } from "node:crypto"
import { generateKeyPair, exportJWK, SignJWT } from "jose"
import { GOOGLE_PORT, GOOGLE_URL, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } from "./fixtures.mjs"

const { publicKey, privateKey } = await generateKeyPair("RS256")
const jwk = { ...(await exportJWK(publicKey)), kid: "fake-1", alg: "RS256", use: "sig" }
const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.send"
const refreshTokens = new Map() // refresh token → email ("Connect Gmail")
const accessTokens = new Map() // access token → email
const sent = [] // { from, raw } messages posted to the stand-in Gmail API
const codes = new Map() // code → { email, verified, nonce, clientId, redirectUri, challenge, used }

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const readBody = (req) => new Promise((ok) => { let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => ok(new URLSearchParams(b))) })
const send = (res, status, body, type = "application/json") => { res.writeHead(status, { "Content-Type": type }); res.end(typeof body === "string" ? body : JSON.stringify(body)) }

http.createServer(async (req, res) => {
  const url = new URL(req.url, GOOGLE_URL)
  if (url.pathname === "/health") return send(res, 200, { ok: true })
  if (url.pathname === "/jwks") return send(res, 200, { keys: [jwk] })

  if (url.pathname === "/auth" && req.method === "GET") {
    const p = url.searchParams
    if (p.get("response_type") !== "code" || p.get("code_challenge_method") !== "S256" || !p.get("code_challenge")) {
      return send(res, 400, "bad request", "text/plain")
    }
    const hidden = ["client_id", "redirect_uri", "state", "nonce", "code_challenge", "scope", "access_type"].map((k) => `<input type="hidden" name="${k}" value="${esc(p.get(k) ?? "")}">`).join("")
    return send(res, 200, `<!doctype html><title>Fake Google</title><h1>Choose an account</h1>
      <form method="post" action="/auth">${hidden}
        <label>Google email <input name="email" aria-label="Google email"></label>
        <label><input type="checkbox" name="nosend" aria-label="Refuse sending"> refuse sending</label>
        <label><input type="checkbox" name="unverified" aria-label="Email not verified"> email not verified</label>
        <button name="go" value="ok">Continue</button> <button name="go" value="cancel">Cancel</button>
      </form>`, "text/html")
  }

  if (url.pathname === "/auth" && req.method === "POST") {
    const f = await readBody(req)
    const back = new URL(f.get("redirect_uri"))
    if (f.get("go") === "cancel") back.searchParams.set("error", "access_denied")
    else {
      const code = randomBytes(16).toString("hex")
      codes.set(code, { email: f.get("email"), verified: !f.get("unverified"), nonce: f.get("nonce"), clientId: f.get("client_id"), redirectUri: f.get("redirect_uri"), challenge: f.get("code_challenge"), offline: f.get("access_type") === "offline", scope: f.get("nosend") ? "openid email" : f.get("scope"), used: false })
      back.searchParams.set("code", code)
    }
    back.searchParams.set("state", f.get("state"))
    res.writeHead(302, { Location: back.toString() })
    return res.end()
  }

  if (url.pathname === "/token" && req.method === "POST") {
    const f = await readBody(req)
    if (f.get("grant_type") === "refresh_token") {
      if (f.get("client_id") !== GOOGLE_CLIENT_ID || f.get("client_secret") !== GOOGLE_CLIENT_SECRET) return send(res, 401, { error: "invalid_client" })
      const email = refreshTokens.get(f.get("refresh_token"))
      if (!email) return send(res, 400, { error: "invalid_grant", error_description: "Token has been expired or revoked." })
      const token = randomBytes(16).toString("hex")
      accessTokens.set(token, email)
      return send(res, 200, { access_token: token, token_type: "Bearer", expires_in: 3599, scope: GMAIL_SCOPE })
    }
    const c = codes.get(f.get("code") ?? "")
    if (!c || c.used) return send(res, 400, { error: "invalid_grant" })
    c.used = true
    if (f.get("client_id") !== c.clientId || f.get("client_secret") !== GOOGLE_CLIENT_SECRET) return send(res, 401, { error: "invalid_client" })
    if (f.get("redirect_uri") !== c.redirectUri) return send(res, 400, { error: "redirect_uri_mismatch" })
    const challenge = createHash("sha256").update(f.get("code_verifier") ?? "").digest("base64url")
    if (challenge !== c.challenge) return send(res, 400, { error: "invalid_grant", error_description: "PKCE" })
    const idToken = await new SignJWT({ email: c.email, email_verified: c.verified, nonce: c.nonce })
      .setProtectedHeader({ alg: "RS256", kid: "fake-1" })
      .setIssuer(GOOGLE_URL)
      .setAudience(c.clientId)
      .setSubject(createHash("sha256").update(c.email).digest("hex").slice(0, 21))
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey)
    let refresh
    if (c.offline) refreshTokens.set((refresh = "e2e-refresh-" + randomBytes(16).toString("hex")), c.email)
    return send(res, 200, { access_token: "unused", token_type: "Bearer", expires_in: 300, id_token: idToken, scope: c.scope ?? undefined, refresh_token: refresh })
  }

  if (url.pathname === "/revoke" && req.method === "POST") {
    const f = await readBody(req)
    if (!refreshTokens.delete(f.get("token"))) return send(res, 400, { error: "invalid_token" })
    accessTokens.clear()
    return send(res, 200, {})
  }

  // Stand-in for the Gmail API's users.messages.send, and a peek at what it got.
  if (url.pathname === "/gmail/send" && req.method === "POST") {
    let body = ""
    for await (const d of req) body += d
    const from = accessTokens.get((req.headers.authorization ?? "").replace("Bearer ", ""))
    if (!from) return send(res, 401, { error: { code: 401, message: "Invalid Credentials" } })
    sent.push({ from, raw: Buffer.from(JSON.parse(body).raw, "base64url").toString("utf8") })
    return send(res, 200, { id: String(sent.length), labelIds: ["SENT"] })
  }
  if (url.pathname === "/gmail/sent") return send(res, 200, { sent, connections: refreshTokens.size })

  send(res, 404, "not found", "text/plain")
}).listen(GOOGLE_PORT, () => console.log(`fake Google on ${GOOGLE_URL} (client ${GOOGLE_CLIENT_ID})`))
