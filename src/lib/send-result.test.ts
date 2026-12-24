import { describe, it, expect } from "vitest"
import { redact, describeSmtpError, describeTwilioError, describeTwilioNetworkError, looksLikeEmail, toE164 } from "./send-result"
import { checkRateLimit, resetRateLimits } from "./rate-limit"

const PASS = "abcd efgh ijkl mnop"
const TOKEN = "f00dfeedcafe1234"

describe("redact", () => {
  it("removes saved secrets and squashes whitespace", () => {
    expect(redact(`login as x with ${PASS}\n\n failed`, [PASS])).toBe("login as x with •••• failed")
  })
  it("ignores empty or very short secrets so it doesn't mangle normal text", () => {
    expect(redact("a b c", ["", null, undefined, "a"])).toBe("a b c")
  })
  it("caps long provider messages", () => {
    const out = redact("x".repeat(1000), [])
    expect(out.length).toBe(300)
    expect(out.endsWith("…")).toBe(true)
  })
})

describe("describeSmtpError", () => {
  it("explains a refused login, with the Gmail hint, and never shows the password", () => {
    const msg = describeSmtpError({ code: "EAUTH", responseCode: 535, response: `535-5.7.8 Username and Password not accepted (${PASS})` }, [PASS])
    expect(msg).toContain("refused the username or password")
    expect(msg).toContain("535-5.7.8 Username and Password not accepted")
    expect(msg).toContain("App Password")
    expect(msg).not.toContain(PASS)
  })
  it("explains connection refused and unknown host", () => {
    expect(describeSmtpError({ code: "ECONNREFUSED", message: "connect ECONNREFUSED 127.0.0.1:1" }, [])).toContain("connection refused")
    expect(describeSmtpError({ code: "EDNS", message: "getaddrinfo ENOTFOUND smtp.gmial.com" }, [])).toContain("smtp.gmial.com")
  })
  it("sees through nodemailer's ECONNECTION wrapper", () => {
    expect(describeSmtpError({ code: "ECONNECTION", message: "connect ECONNREFUSED 127.0.0.1:1" }, [])).toContain("connection refused")
    expect(describeSmtpError({ code: "ESOCKET", message: "getaddrinfo ENOTFOUND smtp.gmial.com" }, [])).toContain("Couldn't find the mail server")
  })
  it("explains a timeout", () => {
    expect(describeSmtpError({ code: "ETIMEDOUT", message: "Connection timeout" }, [])).toContain("Couldn't reach the mail server")
  })
  it("passes anything else through", () => {
    expect(describeSmtpError(new Error("weird"), [])).toBe("The mail server said: weird")
  })
})

describe("describeTwilioError", () => {
  it("bad credentials", () => {
    const msg = describeTwilioError(401, { code: 20003, message: "Authenticate" }, [TOKEN])
    expect(msg).toBe("Twilio said: Authenticate (code 20003). Check the Account SID and Auth Token.")
  })
  it("bad numbers and trial-account limits get their hint", () => {
    expect(describeTwilioError(400, { code: 21211, message: "Invalid 'To' Phone Number: +1555" }, [])).toContain("isn't a valid phone number")
    expect(describeTwilioError(400, { code: 21212, message: "The 'From' number +1 is not a valid phone number" }, [])).toContain("Use your Twilio number")
    expect(describeTwilioError(400, { code: 21608, message: "unverified" }, [])).toContain("verified in the Twilio console")
  })
  it("never repeats the auth token", () => {
    expect(describeTwilioError(400, { message: `bad ${TOKEN}` }, [TOKEN])).not.toContain(TOKEN)
  })
  it("copes with a non-JSON body", () => {
    expect(describeTwilioError(503, null, [])).toBe("Twilio said: HTTP 503.")
  })
  it("network failures", () => {
    expect(describeTwilioNetworkError(Object.assign(new Error("t"), { name: "TimeoutError" }), [])).toContain("15 seconds")
    expect(describeTwilioNetworkError(new Error("getaddrinfo ENOTFOUND api.twilio.com"), [])).toBe("Couldn't reach Twilio: getaddrinfo ENOTFOUND api.twilio.com")
  })
})

describe("recipient checks", () => {
  it("emails", () => {
    expect(looksLikeEmail("shop@example.com")).toBe(true)
    for (const bad of ["", "shop", "shop@", "a b@c.com", "x@y"]) expect(looksLikeEmail(bad), bad).toBe(false)
  })
  it("phone numbers become +E.164", () => {
    expect(toE164("(212) 555-0100")).toBe("+12125550100")
    expect(toE164("1-212-555-0100")).toBe("+12125550100")
    expect(toE164("+44 20 7946 0958")).toBe("+442079460958")
    for (const bad of ["", "555-0100", "12345678901234567"]) expect(toE164(bad), bad).toBeNull()
  })
})

describe("test-send rate limit", () => {
  it("allows one try per 10 seconds per kind and user", () => {
    resetRateLimits()
    expect(checkRateLimit("test-send:email:admin", 1, 10_000).ok).toBe(true)
    const second = checkRateLimit("test-send:email:admin", 1, 10_000)
    expect(second.ok).toBe(false)
    expect(second.retryAfterSec).toBeGreaterThan(0)
    expect(checkRateLimit("test-send:sms:admin", 1, 10_000).ok).toBe(true)
  })
})
