// Stand-in for Square's payment links API, with the rules Moonlight depends on:
// a repeated idempotency key returns the same link, the same key with a
// different body is refused, and deleting a link cancels its order.
import http from "node:http"
import { SQUARE_PORT, SQUARE_URL } from "./fixtures.mjs"

const byKey = new Map() // idempotency key -> { body, link }
const links = new Map() // link id -> { ...link, amount, deleted }

const server = http.createServer(async (req, res) => {
  const send = (status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)) }
  const path = new URL(req.url, SQUARE_URL).pathname
  if (path === "/health") return send(200, { ok: true })
  if (path === "/links") return send(200, [...links.values()]) // for the specs
  if (req.headers.authorization !== "Bearer e2e-square-token") return send(401, { errors: [{ detail: "This request could not be authorized." }] })

  const base = "/v2/online-checkout/payment-links"
  if (req.method === "POST" && path === base) {
    let raw = ""
    for await (const chunk of req) raw += chunk
    const body = JSON.parse(raw)
    const seen = byKey.get(body.idempotency_key)
    if (seen) {
      if (seen.raw !== raw) return send(400, { errors: [{ code: "IDEMPOTENCY_KEY_REUSED", detail: "The idempotency key can only be retried with the same request data." }] })
      return send(200, { payment_link: seen.link })
    }
    const n = links.size + 1
    const link = { id: `LINK${n}`, url: `https://square.example/pay/${n}`, order_id: `E2E-LINK-ORDER-${n}` }
    byKey.set(body.idempotency_key, { raw, link })
    links.set(link.id, { ...link, amount: body.quick_pay.price_money.amount, deleted: false })
    return send(200, { payment_link: link })
  }
  if (req.method === "DELETE" && path.startsWith(`${base}/`)) {
    const link = links.get(path.slice(base.length + 1))
    if (!link || link.deleted) return send(404, { errors: [{ detail: "Not found." }] })
    link.deleted = true
    return send(200, { id: link.id, cancelled_order_id: link.order_id })
  }
  send(404, { errors: [{ detail: "Not found." }] })
})
server.listen(SQUARE_PORT, () => console.log(`fake Square on ${SQUARE_URL}`))
