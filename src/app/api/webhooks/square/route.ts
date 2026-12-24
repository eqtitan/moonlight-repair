import { NextRequest, NextResponse } from "next/server"
import { getSetting } from "@/lib/settings"
import { verifySquareSignature } from "@/lib/secure-compare"
import { publicUrl } from "@/lib/public-url"
import { parseSquarePaymentEvent, shouldRecordSquarePayment } from "@/lib/square-webhook"
import { recordSquarePayment } from "@/lib/square-payment"
import { logAudit } from "@/lib/audit"
import { logError } from "@/lib/error-log"

export async function POST(req: NextRequest) {
  // Fail closed: without a signature key we can't tell Square from anyone
  // else, and this endpoint records money against invoices.
  const signatureKey = await getSetting("square_webhook_key")
  if (!signatureKey) {
    return NextResponse.json({ error: "Square webhook not configured" }, { status: 503 })
  }

  let rawBody: string
  try {
    rawBody = await req.text()
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 })
  }

  // Square signs: notificationUrl + body
  const notificationUrl = publicUrl() + "/api/webhooks/square"
  const signature = req.headers.get("x-square-hmacsha256-signature")
  if (!verifySquareSignature(signatureKey, notificationUrl, rawBody, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 })
  }

  try {
    // Square sends payment.created and payment.updated; money is in once the
    // payment's status is COMPLETED. Anything else is acknowledged and ignored,
    // so Square doesn't keep retrying it.
    const ev = parseSquarePaymentEvent(JSON.parse(rawBody))
    if (!ev || !shouldRecordSquarePayment(ev)) return NextResponse.json({ ok: true, recorded: false })

    const { outcome, invoiceId, overpaid } = await recordSquarePayment(ev)
    if (outcome === "recorded") {
      await logAudit("invoice.payment", "invoice", invoiceId!, `SQUARE ${ev.amount.toFixed(2)} (Square payment ${ev.paymentId})`)
      if (overpaid && overpaid > 0) {
        await logError("Square webhook", new Error(`Square payment ${ev.paymentId} overpaid invoice ${invoiceId} by $${overpaid.toFixed(2)} (it was already paid or the link was for more than was owed). Refund the extra in Square.`))
      }
    } else if (outcome === "invoice-void") {
      await logError("Square webhook", new Error(`Square payment ${ev.paymentId} of $${ev.amount.toFixed(2)} arrived for VOID invoice ${invoiceId}; not recorded. Refund it in Square or record it by hand.`))
    } else if (outcome === "no-matching-invoice") {
      // Card payments taken in Square that didn't come from a Moonlight link.
      console.info(`Square payment ${ev.paymentId} (order ${ev.orderId}) matches no invoice; ignored`)
    }
    return NextResponse.json({ ok: true, recorded: outcome === "recorded", outcome, ...(overpaid ? { overpaid } : {}) })
  } catch (err) {
    await logError("POST /api/webhooks/square", err)
    return NextResponse.json({ error: "Internal error" }, { status: 500 })
  }
}
