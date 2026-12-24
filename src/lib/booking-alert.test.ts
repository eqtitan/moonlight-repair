import { describe, expect, it } from "vitest"
import { buildBookingAlert } from "./booking-alert"

const booking = { name: "Ann Lee", phone: "212-555-0101", email: null, serviceType: "Laptop", notes: "Slow\nand hot", date: "2026-12-28", time: "10:00" }

describe("buildBookingAlert", () => {
  it("says who, what and when, with a link for staff", () => {
    const m = buildBookingAlert(booking, "http://shop.local:7070")
    expect(m.subject).toBe("New booking: Ann Lee, 2026-12-28 at 10:00")
    for (const s of ["212-555-0101", "Laptop", "Slow<br>and hot", "http://shop.local:7070/appointments"]) expect(m.body).toContain(s)
    expect(m.body).not.toContain("<td>Email</td>")
  })
  it("escapes what was typed on the public form", () => {
    const m = buildBookingAlert({ ...booking, name: 'A\r\nBcc: x@example.com', notes: '<img src=x onerror="1">' }, "http://shop.local")
    expect(m.subject).not.toMatch(/[\r\n]/)
    expect(m.body).not.toContain("<img")
  })
})
