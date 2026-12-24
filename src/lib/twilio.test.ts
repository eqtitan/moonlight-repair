import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/settings", () => ({
  getSettings: async () => ({ twilio_account_sid: "AC_test", twilio_auth_token: "not-real", twilio_from_number: "+15555550100" }),
}))
import { trySendSms } from "./twilio"

const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response("{}", { status: 201 }))
beforeEach(() => { fetchMock.mockClear(); vi.stubGlobal("fetch", fetchMock) })
afterEach(() => vi.unstubAllGlobals())

describe("trySendSms", () => {
  it("sends to +E.164 however the customer's number was typed", async () => {
    for (const typed of ["(212) 555-0101", "212-555-0101", "2125550101", "1 212 555 0101", "+12125550101"]) {
      expect(await trySendSms(typed, "Hi")).toEqual({ ok: true })
      const body = new URLSearchParams(fetchMock.mock.lastCall![1].body as string)
      expect(body.get("To"), typed).toBe("+12125550101")
    }
  })
  it("says so, and calls nobody, when the number is incomplete", async () => {
    const r = await trySendSms("555-0101", "Hi")
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("555-0101") })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
