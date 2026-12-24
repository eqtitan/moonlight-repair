import { describe, it, expect } from "vitest"
import { cleanNoteBody, isNoteKind, noteUrgency, parseNoteDue, sortNotes, MAX_NOTE_LENGTH } from "./sticky-notes"
import { benchStyle, nextColor, parseBenchList, planBenchSync, BENCH_STYLES } from "./benches"

describe("sticky notes", () => {
  const today = "2026-11-10"
  it("classifies due dates", () => {
    expect(noteUrgency(null, today)).toBe("none")
    expect(noteUrgency("2026-11-09", today)).toBe("overdue")
    expect(noteUrgency(today, today)).toBe("today")
    expect(noteUrgency("2026-11-11", today)).toBe("upcoming")
  })
  it("sorts overdue, today, upcoming by date, then undated (newest first)", () => {
    const at = (s: string) => new Date(`2026-11-0${s}T12:00:00Z`)
    const notes = [
      { id: "undated-old", dueDate: null, createdAt: at("1") },
      { id: "later", dueDate: "2026-11-20", createdAt: at("1") },
      { id: "today", dueDate: today, createdAt: at("1") },
      { id: "undated-new", dueDate: null, createdAt: at("5") },
      { id: "soon", dueDate: "2026-11-12", createdAt: at("1") },
      { id: "overdue", dueDate: "2026-11-01", createdAt: at("1") },
    ]
    expect(sortNotes(notes, today).map((n) => n.id)).toEqual(["overdue", "today", "soon", "later", "undated-new", "undated-old"])
  })
  it("validates kind, body and due date", () => {
    expect(isNoteKind("CALLBACK")).toBe(true)
    expect(isNoteKind("callback")).toBe(false)
    expect(cleanNoteBody("  \r\n ")).toBeNull()
    expect(cleanNoteBody("a\r\nb")).toBe("a\nb")
    expect(cleanNoteBody("x".repeat(900))!.length).toBe(MAX_NOTE_LENGTH)
    expect(parseNoteDue("")).toEqual({ ok: true, date: null })
    expect(parseNoteDue("2026-11-31").ok).toBe(false)
    expect(parseNoteDue("2026-11-30")).toEqual({ ok: true, date: "2026-11-30" })
  })
})

describe("benches", () => {
  it("parses the editor list, cleaning names and colours", () => {
    expect(parseBenchList(JSON.stringify([
      { name: " Bench  1 ", color: "violet" }, { name: "bench 1", color: "red" },
      { name: "", color: "blue" }, { name: "Shelf A", color: "pink" }, null, 3,
    ]))).toEqual([{ name: "Bench 1", color: "violet" }, { name: "Shelf A", color: "zinc" }])
    expect(parseBenchList("nope")).toEqual([])
  })
  it("cycles colours and falls back for unknown ones", () => {
    expect(nextColor("violet")).toBe("blue")
    expect(nextColor("zinc")).toBe("violet")
    expect(benchStyle("pink")).toBe(BENCH_STYLES.zinc)
  })
  const existing = [
    { id: "b1", name: "Bench 1", color: "violet", active: true, sortOrder: 10 },
    { id: "b2", name: "Bench 2", color: "blue", active: true, sortOrder: 20 },
    { id: "old", name: "Shelf Z", color: "zinc", active: false, sortOrder: 90 },
  ]
  it("does nothing when unchanged", () => {
    expect(planBenchSync(existing, [{ name: "Bench 1", color: "violet" }, { name: "Bench 2", color: "blue" }])).toEqual({ create: [], update: [] })
  })
  it("creates, recolours, retires and reactivates", () => {
    const p = planBenchSync(existing, [{ name: "bench 1", color: "red" }, { name: "Shelf Z", color: "zinc" }, { name: "Cubby", color: "amber" }])
    expect(p.create).toEqual([{ name: "Cubby", color: "amber", sortOrder: 30 }])
    expect(p.update).toEqual([
      { id: "b1", color: "red", active: true, sortOrder: 10 },
      { id: "old", color: "zinc", active: true, sortOrder: 20 },
      { id: "b2", color: "blue", active: false, sortOrder: 20 },
    ])
  })
})
