import { describe, it, expect } from "vitest"
import {
  addMonths, addDays, daysBetween, isDateString, renderReminderMessage, deviceLabel,
  reminderChannels, unreachableReason, reminderStatus, isDueForAutoSend, checkDueDate,
  cleanMessage, deliverReminder, afterDelivery, MAX_SEND_ATTEMPTS, MAX_MESSAGE_LENGTH,
} from "./service-reminders"

describe("dates", () => {
  it("adds months, clamping to the end of the month", () => {
    expect(addMonths("2026-11-06", 6)).toBe("2027-05-06")
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28")
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29")
    expect(addMonths("2026-08-31", 12)).toBe("2027-08-31")
  })
  it("adds days across month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01")
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28")
  })
  it("counts days between dates, across a DST change", () => {
    expect(daysBetween("2026-11-01", "2026-11-15")).toBe(14)
    expect(daysBetween("2026-03-01", "2026-03-15")).toBe(14)
    expect(daysBetween("2026-11-15", "2026-11-01")).toBe(-14)
  })
  it("accepts only real dates", () => {
    expect(isDateString("2026-02-28")).toBe(true)
    expect(isDateString("2026-02-30")).toBe(false)
    expect(isDateString("2026-2-3")).toBe(false)
    expect(isDateString("")).toBe(false)
  })
})

describe("checkDueDate", () => {
  const today = "2026-11-06"
  it("allows today, the future, and yesterday (browser behind the server)", () => {
    expect(checkDueDate("2027-05-06", today)).toEqual({ ok: true, date: "2027-05-06" })
    expect(checkDueDate(today, today).ok).toBe(true)
    expect(checkDueDate("2026-11-05", today).ok).toBe(true)
  })
  it("refuses the past, far future and junk", () => {
    expect(checkDueDate("2026-11-04", today).ok).toBe(false)
    expect(checkDueDate("2032-01-01", today).ok).toBe(false)
    expect(checkDueDate("soon", today).ok).toBe(false)
  })
})

describe("messages", () => {
  const vars = { first: "Dee", device: "Lenovo ThinkPad", business: "Acme Repair", phone: "212-555-0100" }
  it("fills placeholders", () => {
    expect(renderReminderMessage("Hi {first}, your {device} is due. {business} {phone}", vars))
      .toBe("Hi Dee, your Lenovo ThinkPad is due. Acme Repair 212-555-0100")
  })
  it("leaves unknown placeholders and tidies gaps from empty ones", () => {
    expect(renderReminderMessage("Hi {first} {nick}, call {phone}", { ...vars, phone: "" })).toBe("Hi Dee {nick}, call")
  })
  it("labels devices", () => {
    expect(deviceLabel({ type: "Laptop", brand: "Lenovo", model: null })).toBe("Lenovo")
    expect(deviceLabel({ type: "Desktop", brand: null, model: null })).toBe("desktop")
    expect(deviceLabel(null)).toBe("computer")
  })
  it("cleans and caps the message", () => {
    expect(cleanMessage("  \r\n ")).toBeNull()
    expect(cleanMessage("a".repeat(600))!.length).toBe(MAX_MESSAGE_LENGTH)
  })
})

describe("channels", () => {
  const both = { sms: true, email: true }
  it("texts only customers who opted in", () => {
    expect(reminderChannels({ phone: "2125550100", email: null, smsOptIn: false }, both)).toEqual([])
    expect(reminderChannels({ phone: "2125550100", email: null, smsOptIn: true }, both)).toEqual(["SMS"])
    expect(reminderChannels({ phone: "2125550100", email: "d@x.com", smsOptIn: true }, both)).toEqual(["SMS", "EMAIL"])
  })
  it("skips channels that aren't set up", () => {
    expect(reminderChannels({ phone: "2125550100", email: "d@x.com", smsOptIn: true }, { sms: false, email: true })).toEqual(["EMAIL"])
  })
  it("explains why a customer can't be reached", () => {
    expect(unreachableReason({ phone: "1", email: null, smsOptIn: true }, { sms: false, email: false })).toBe("No SMS or email is set up in Settings yet")
    expect(unreachableReason({ phone: "1", email: null, smsOptIn: false }, both)).toBe("Customer can't be reached: not opted in to texts, no email address")
    expect(unreachableReason({ phone: "1", email: "d@x.com", smsOptIn: false }, both)).toBeNull()
  })
})

describe("status and auto-send", () => {
  const today = "2026-11-20"
  const base = { dueDate: "2026-11-20", sentAt: null, cancelledAt: null, attempts: 0 }
  it("classifies reminders", () => {
    expect(reminderStatus({ ...base, dueDate: "2026-11-21" }, today)).toBe("upcoming")
    expect(reminderStatus(base, today)).toBe("due")
    expect(reminderStatus({ ...base, dueDate: "2026-11-06" }, today)).toBe("due")
    expect(reminderStatus({ ...base, dueDate: "2026-11-05" }, today)).toBe("missed")
    expect(reminderStatus({ ...base, sentAt: new Date() }, today)).toBe("sent")
    expect(reminderStatus({ ...base, cancelledAt: new Date(), sentAt: new Date() }, today)).toBe("cancelled")
    expect(reminderStatus({ ...base, attempts: MAX_SEND_ATTEMPTS }, today)).toBe("failed")
  })
  it("auto-sends only due ones", () => {
    expect(isDueForAutoSend(base, today)).toBe(true)
    expect(isDueForAutoSend({ ...base, dueDate: "2026-11-21" }, today)).toBe(false)
    expect(isDueForAutoSend({ ...base, dueDate: "2026-10-01" }, today)).toBe(false)
    expect(isDueForAutoSend({ ...base, sentAt: new Date() }, today)).toBe(false)
    expect(isDueForAutoSend({ ...base, attempts: 2 }, today)).toBe(true)
  })
})

describe("delivery", () => {
  const now = new Date("2026-11-20T14:00:00Z")
  it("counts as sent when any channel gets through", async () => {
    const r = await deliverReminder(["SMS", "EMAIL"], { sms: async () => false, email: async () => true })
    expect(r).toEqual({ sent: ["EMAIL"], failed: ["SMS"] })
    expect(afterDelivery(0, r, now)).toEqual({ sentAt: now, sentVia: "EMAIL", attempts: 1, lastError: "SMS failed" })
  })
  it("treats a thrown sender as a failure and keeps the reminder pending", async () => {
    const r = await deliverReminder(["SMS"], { sms: async () => { throw new Error("boom") }, email: async () => true })
    expect(r).toEqual({ sent: [], failed: ["SMS"] })
    expect(afterDelivery(1, r, now)).toEqual({ sentAt: null, sentVia: null, attempts: 2, lastError: "SMS failed" })
  })
  it("sends nothing when there is no channel", async () => {
    let calls = 0
    const r = await deliverReminder([], { sms: async () => { calls++; return true }, email: async () => { calls++; return true } })
    expect(calls).toBe(0)
    expect(afterDelivery(0, r, now).lastError).toBe("No channel")
  })
})
