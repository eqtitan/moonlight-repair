"use client"

import { useState, useTransition, useRef, type ReactNode } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { formatCurrency, formatDateTime } from "@/lib/utils"
import { CatalogCombobox } from "@/components/catalog-combobox"
import { quoteBreakdown } from "@/lib/quote"
import type { TicketStatus } from "@/generated/prisma/enums"

const STATUS_PIPELINE: TicketStatus[] = [
  "INTAKE", "DIAGNOSE", "QUOTE_SENT", "APPROVED", "IN_REPAIR", "READY", "CLOSED",
]

const STATUS_LABELS: Record<string, string> = {
  INTAKE: "Intake", DIAGNOSE: "Diagnose", QUOTE_SENT: "Quote Sent",
  APPROVED: "Approved", IN_REPAIR: "In Repair", READY: "Ready",
  CLOSED: "Closed", CANCELLED: "Cancelled",
}

const STATUS_COLORS: Record<string, string> = {
  INTAKE: "bg-zinc-700 text-zinc-300",
  DIAGNOSE: "bg-blue-900/60 text-blue-300",
  QUOTE_SENT: "bg-yellow-900/60 text-yellow-300",
  APPROVED: "bg-emerald-900/60 text-emerald-300",
  IN_REPAIR: "bg-violet-900/60 text-violet-300",
  READY: "bg-teal-900/60 text-teal-300",
  CLOSED: "bg-zinc-800 text-zinc-500",
  CANCELLED: "bg-red-900/60 text-red-300",
}

type Note = { id: string; content: string; isInternal: boolean; createdAt: Date }
type Part = { id: string; partId: string; quantity: number; unitPriceAtSale: number; part: { name: string; taxable: boolean } }
type Photo = { id: string; filename: string; label: string | null; createdAt: Date }
type PartOption = { id: string; name: string; sellPrice: number; quantityOnHand: number; kind: string; rateType: string | null }
type TechOption = { id: string; name: string }
type ChecklistTemplateOption = { id: string; name: string; deviceTypeHint: string | null }
type ChecklistItem = { id: string; label: string; checked: boolean; note: string | null; sortOrder: number }
type Ticket = {
  id: string
  ticketCode: string
  title: string
  reportedIssue: string | null
  conditionNotes: string | null
  status: TicketStatus
  diagnosis: string | null
  resolution: string | null
  quoteAmount: number | null
  estimatedCompletionDate: Date | null
  laborMinutes: number
  timerStartedAt: Date | null
  warrantyDays: number
  warrantyExpiresAt: Date | null
  authSignedAt: Date | null
  createdAt: Date
  updatedAt: Date
  customer: { id: string; name: string; phone: string | null; email: string | null }
  device: { id: string; type: string; brand: string | null; model: string | null; serialNumber: string | null; customerPassword: string | null } | null
  assignedTo: { id: string; name: string } | null
  notes: Note[]
  parts: Part[]
  photos: Photo[]
  checklistItems: ChecklistItem[]
  invoice: { id: string; status: string; total: number } | null
}

function fmtMinutes(m: number) {
  if (m < 60) return `${m}m`
  return `${Math.floor(m / 60)}h ${m % 60}m`
}

export function TicketDetailClient({
  ticket, allParts, technicians, checklistTemplates, taxRate,
  advanceStatus, addNote, updateField, addPart, addCustomLine, removePart,
  assignTechnician, updateEta, startTimer, stopTimer, setLaborMinutes, updateWarrantyDays, markAuthSigned,
  attachChecklist, toggleChecklistItem, updateChecklistItemNote, depositsSlot, remindersSlot, workbenchSlot, benchSlot, notesSlot,
}: {
  ticket: Ticket
  allParts: PartOption[]
  technicians: TechOption[]
  checklistTemplates: ChecklistTemplateOption[]
  taxRate: number
  advanceStatus: (status: TicketStatus) => Promise<{ success?: boolean; error?: string }>
  addNote: (fd: FormData) => Promise<{ success?: boolean; error?: string; note?: Note }>
  updateField: (field: "diagnosis" | "resolution" | "quoteAmount", value: string) => Promise<{ success?: boolean }>
  addPart: (partId: string, quantity: number) => Promise<{ success?: boolean; error?: string; ticketPart?: { id: string; partId: string; quantity: number; unitPriceAtSale: number; name: string; taxable: boolean } }>
  addCustomLine: (description: string, unitPrice: number, quantity: number, taxable: boolean) => Promise<{ success?: boolean; error?: string; ticketPart?: { id: string; partId: string; quantity: number; unitPriceAtSale: number; name: string; taxable: boolean } }>
  removePart: (ticketPartId: string) => Promise<void>
  assignTechnician: (techId: string | null) => Promise<{ success?: boolean }>
  updateEta: (date: string | null) => Promise<{ success?: boolean }>
  startTimer: () => Promise<{ success?: boolean; error?: string }>
  stopTimer: () => Promise<{ success?: boolean; elapsed?: number; error?: string }>
  setLaborMinutes: (minutes: number) => Promise<{ success?: boolean }>
  updateWarrantyDays: (days: number) => Promise<{ success?: boolean; error?: string }>
  markAuthSigned: (signed: boolean) => Promise<{ success?: boolean }>
  attachChecklist: (templateId: string) => Promise<{ success?: boolean; error?: string; items?: ChecklistItem[] }>
  toggleChecklistItem: (itemId: string, checked: boolean) => Promise<{ success?: boolean }>
  updateChecklistItemNote: (itemId: string, note: string) => Promise<{ success?: boolean }>
  depositsSlot?: ReactNode
  remindersSlot?: ReactNode
  workbenchSlot?: ReactNode
  benchSlot?: ReactNode
  notesSlot?: ReactNode
}) {
  const [currentStatus, setCurrentStatus] = useState<TicketStatus>(ticket.status)
  const [assignedTo, setAssignedTo] = useState<TechOption | null>(ticket.assignedTo)
  const [notes, setNotes] = useState<Note[]>(ticket.notes)
  const [ticketParts, setTicketParts] = useState<Part[]>(ticket.parts)
  const [photos, setPhotos] = useState<Photo[]>(ticket.photos)
  const [noteContent, setNoteContent] = useState("")
  const [noteIsInternal, setNoteIsInternal] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const [pending, startTransition] = useTransition()
  const [fieldEdit, setFieldEdit] = useState<"diagnosis" | "resolution" | "quoteAmount" | null>(null)
  const [fieldValue, setFieldValue] = useState("")
  const [showAddPart, setShowAddPart] = useState(false)
  const [selectedPartId, setSelectedPartId] = useState("")
  const [partQty, setPartQty] = useState(1)
  const [partError, setPartError] = useState<string | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [showCustom, setShowCustom] = useState(false)
  const [custom, setCustom] = useState({ description: "", price: "", qty: 1, taxable: true })
  const [customError, setCustomError] = useState<string | null>(null)
  const [eta, setEta] = useState<string>(
    ticket.estimatedCompletionDate
      ? new Date(ticket.estimatedCompletionDate).toISOString().slice(0, 10)
      : ""
  )
  const [timerRunning, setTimerRunning] = useState(!!ticket.timerStartedAt)
  const [totalMinutes, setTotalMinutes] = useState(ticket.laborMinutes)
  const [laborEdit, setLaborEdit] = useState(false)
  const [laborInput, setLaborInput] = useState(String(ticket.laborMinutes))
  const [photoLabel, setPhotoLabel] = useState("")
  const [photoUploading, setPhotoUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [warrantyDays, setWarrantyDays] = useState(String(ticket.warrantyDays))
  const [authSigned, setAuthSigned] = useState(!!ticket.authSignedAt)
  const [checklistItems, setChecklistItems] = useState<ChecklistItem[]>(ticket.checklistItems)
  const [selectedChecklistTemplateId, setSelectedChecklistTemplateId] = useState("")
  const [checklistNoteEdit, setChecklistNoteEdit] = useState<string | null>(null)
  const [checklistNoteValue, setChecklistNoteValue] = useState("")
  const router = useRouter()

  const quote = quoteBreakdown(
    ticketParts.map((tp) => ({ qty: tp.quantity, unitPrice: tp.unitPriceAtSale, taxable: tp.part.taxable })),
    ticket.quoteAmount,
    taxRate,
  )
  const currentIndex = STATUS_PIPELINE.indexOf(currentStatus)
  const isClosed = currentStatus === "CLOSED" || currentStatus === "CANCELLED"
  const nextStatus = !isClosed && currentIndex < STATUS_PIPELINE.length - 1
    ? STATUS_PIPELINE[currentIndex + 1] : null

  function handleAdvance(status: TicketStatus) {
    // The signed authorization is the shop's protection if a repair is
    // disputed, so closing without one asks first (it used to close silently).
    if (status === "CLOSED" && !authSigned &&
        !window.confirm("The repair authorization was never marked signed. Close this ticket anyway?")) return
    setStatusError(null)
    startTransition(async () => {
      const result = await advanceStatus(status)
      if (result.error) setStatusError(result.error)
      if (result.success) {
        setCurrentStatus(status)
        // Re-pull server-rendered content so the rest of the page (auto-notes,
        // status-gated controls) reflects the change, not just the stepper.
        router.refresh()
      }
    })
  }

  function handleAddNote(e: React.FormEvent) {
    e.preventDefault()
    if (!noteContent.trim()) return
    const fd = new FormData()
    fd.set("content", noteContent)
    fd.set("isInternal", noteIsInternal ? "true" : "false")
    startTransition(async () => {
      const result = await addNote(fd)
      if (result.success && result.note) {
        setNotes((prev) => [...prev, result.note!])
        setNoteContent("")
      }
    })
  }

  function handleAddPart() {
    if (!selectedPartId) return
    setPartError(null)
    startTransition(async () => {
      const result = await addPart(selectedPartId, partQty)
      if (result.error || !result.ticketPart) {
        setPartError(result.error ?? "Could not add part")
      } else {
        const tp = result.ticketPart
        setTicketParts((prev) => {
          // Server merges duplicate parts — replace existing row if present
          const without = prev.filter((p) => p.id !== tp.id)
          return [...without, {
            id: tp.id, partId: tp.partId, quantity: tp.quantity,
            unitPriceAtSale: tp.unitPriceAtSale, part: { name: tp.name, taxable: tp.taxable },
          }]
        })
        setShowAddPart(false); setSelectedPartId(""); setPartQty(1)
      }
    })
  }

  function handleAddCustom() {
    setCustomError(null)
    startTransition(async () => {
      const result = await addCustomLine(custom.description, parseFloat(custom.price), custom.qty, custom.taxable)
      if (result.error || !result.ticketPart) { setCustomError(result.error ?? "Could not add the item"); return }
      const tp = result.ticketPart
      setTicketParts((prev) => [...prev, {
        id: tp.id, partId: tp.partId, quantity: tp.quantity,
        unitPriceAtSale: tp.unitPriceAtSale, part: { name: tp.name, taxable: tp.taxable },
      }])
      setShowCustom(false)
      setCustom({ description: "", price: "", qty: 1, taxable: true })
    })
  }

  function handleRemovePart(tp: Part) {
    startTransition(async () => {
      await removePart(tp.id)
      setTicketParts((prev) => prev.filter((p) => p.id !== tp.id))
    })
  }

  function handleAttachChecklist() {
    if (!selectedChecklistTemplateId) return
    startTransition(async () => {
      const result = await attachChecklist(selectedChecklistTemplateId)
      if (result.success && result.items) {
        setChecklistItems((prev) => [...prev, ...result.items!])
        setSelectedChecklistTemplateId("")
      }
    })
  }

  function handleToggleChecklistItem(item: ChecklistItem) {
    const next = !item.checked
    setChecklistItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, checked: next } : i)))
    startTransition(async () => { await toggleChecklistItem(item.id, next) })
  }

  function saveChecklistNote(itemId: string) {
    setChecklistItems((prev) => prev.map((i) => (i.id === itemId ? { ...i, note: checklistNoteValue || null } : i)))
    setChecklistNoteEdit(null)
    startTransition(async () => { await updateChecklistItemNote(itemId, checklistNoteValue) })
  }

  function startEdit(field: "diagnosis" | "resolution" | "quoteAmount", current: string | number | null) {
    setFieldEdit(field); setFieldValue(current?.toString() ?? "")
  }

  function saveField() {
    if (!fieldEdit) return
    startTransition(async () => { await updateField(fieldEdit, fieldValue); setFieldEdit(null) })
  }

  function handleEtaChange(val: string) {
    setEta(val)
    startTransition(async () => { await updateEta(val || null) })
  }

  function handleTimerToggle() {
    if (timerRunning) {
      startTransition(async () => {
        const r = await stopTimer()
        if (r.success) { setTimerRunning(false); setTotalMinutes((m) => m + (r.elapsed ?? 0)) }
      })
    } else {
      startTransition(async () => {
        const r = await startTimer()
        if (r.success) setTimerRunning(true)
      })
    }
  }

  function saveLaborMinutes() {
    const m = Math.max(0, parseInt(laborInput) || 0)
    setTotalMinutes(m)
    setLaborEdit(false)
    startTransition(async () => { await setLaborMinutes(m) })
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setPhotoUploading(true)
    const fd = new FormData()
    fd.append("file", file)
    if (photoLabel) fd.append("label", photoLabel)
    const res = await fetch(`/api/tickets/${ticket.id}/photos`, { method: "POST", body: fd })
    const data = await res.json()
    if (data.photo) setPhotos((prev) => [...prev, data.photo])
    setPhotoLabel("")
    setPhotoUploading(false)
    if (fileInputRef.current) fileInputRef.current.value = ""
  }

  async function handleDeletePhoto(photoId: string) {
    await fetch(`/api/tickets/${ticket.id}/photos/${photoId}`, { method: "DELETE" })
    setPhotos((prev) => prev.filter((p) => p.id !== photoId))
  }

  const deviceLabel = ticket.device
    ? `${ticket.device.brand ?? ""} ${ticket.device.model ?? ""}`.trim() || ticket.device.type
    : null

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <Link href="/tickets" className="text-zinc-500 hover:text-zinc-300 text-sm">← Tickets</Link>
            <span className="text-zinc-700">/</span>
            <span className="font-mono text-sm text-zinc-500">{ticket.ticketCode}</span>
          </div>
          <h1 className="text-xl font-bold text-white">{ticket.title}</h1>
          <p className="text-sm text-zinc-500 mt-1">
            <Link href={`/customers/${ticket.customer.id}`} className="hover:text-zinc-300">{ticket.customer.name}</Link>
            {deviceLabel && <> · {deviceLabel}</>}
            {" · "}{formatDateTime(ticket.createdAt)}
          </p>
        </div>
        <span className={`text-xs px-3 py-1 rounded-full font-medium ${STATUS_COLORS[currentStatus]}`}>
          {STATUS_LABELS[currentStatus]}
        </span>
      </div>

      {/* Status stepper */}
      {!isClosed && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
          <div className="flex items-center gap-0 mb-4 overflow-x-auto">
            {STATUS_PIPELINE.map((s, i) => {
              const done = i < currentIndex; const active = i === currentIndex
              return (
                <div key={s} className="flex items-center flex-shrink-0">
                  <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${done ? "bg-emerald-600 text-white" : active ? "bg-violet-600 text-white" : "bg-zinc-700 text-zinc-500"}`}>
                    {done ? "✓" : i + 1}
                  </div>
                  <span className={`text-xs ml-1.5 ${active ? "text-zinc-200" : "text-zinc-500"} whitespace-nowrap`}>{STATUS_LABELS[s]}</span>
                  {i < STATUS_PIPELINE.length - 1 && <div className="w-4 h-px bg-zinc-700 mx-2 flex-shrink-0" />}
                </div>
              )
            })}
          </div>
          <div className="flex gap-2">
            {nextStatus && (
              <button onClick={() => handleAdvance(nextStatus)} disabled={pending}
                className="px-4 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors">
                {pending ? "Updating…" : `Advance to ${STATUS_LABELS[nextStatus]} →`}
              </button>
            )}
            <button onClick={() => handleAdvance("CANCELLED")} disabled={pending}
              className="px-4 py-2 bg-zinc-800 hover:bg-red-900/40 hover:text-red-300 text-zinc-400 text-sm rounded-lg transition-colors">
              Cancel ticket
            </button>
          </div>
          {statusError && <p className="mt-2 text-sm text-red-400">{statusError}</p>}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main column */}
        <div className="lg:col-span-2 space-y-4">
          {/* What the customer said and the device's condition at drop-off */}
          {(ticket.reportedIssue || ticket.conditionNotes) && (
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2">
              <h3 className="text-sm font-semibold text-zinc-300">At drop-off</h3>
              {ticket.reportedIssue && (
                <div>
                  <p className="text-xs text-zinc-500">Customer says</p>
                  <p className="text-sm text-zinc-300 whitespace-pre-line">{ticket.reportedIssue}</p>
                </div>
              )}
              {ticket.conditionNotes && (
                <div>
                  <p className="text-xs text-zinc-500">Condition</p>
                  <p className="text-sm text-zinc-300 whitespace-pre-line">{ticket.conditionNotes}</p>
                </div>
              )}
            </div>
          )}
          {/* Diagnosis & resolution */}
          {(["diagnosis", "resolution"] as const).map((field) => (
            <div key={field} className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold text-zinc-300 capitalize">{field}</h3>
                <button onClick={() => startEdit(field, ticket[field])} className="text-xs text-violet-400 hover:text-violet-300">
                  {fieldEdit === field ? "" : "Edit"}
                </button>
              </div>
              {fieldEdit === field ? (
                <div className="space-y-2">
                  <textarea value={fieldValue} onChange={(e) => setFieldValue(e.target.value)} rows={4}
                    className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 resize-none" />
                  <div className="flex gap-2">
                    <button onClick={saveField} disabled={pending} className="px-3 py-1.5 bg-violet-600 hover:bg-violet-500 text-white text-xs rounded-lg">Save</button>
                    <button onClick={() => setFieldEdit(null)} className="px-3 py-1.5 bg-zinc-800 text-zinc-400 text-xs rounded-lg">Cancel</button>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-zinc-400 whitespace-pre-wrap">
                  {ticket[field] || <span className="text-zinc-600 italic">None added yet</span>}
                </p>
              )}
            </div>
          ))}

          {/* Photos */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-semibold text-zinc-300">Photos</h3>
            {photos.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {photos.map((photo) => (
                  <div key={photo.id} className="relative group rounded-lg overflow-hidden border border-zinc-700">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/uploads/${photo.filename}`}
                      alt={photo.label ?? "Ticket photo"}
                      className="w-full h-24 object-cover"
                    />
                    {photo.label && (
                      <div className="absolute bottom-0 left-0 right-0 bg-black/70 text-xs text-zinc-300 px-2 py-0.5 truncate">
                        {photo.label}
                      </div>
                    )}
                    {!isClosed && (
                      <button
                        onClick={() => handleDeletePhoto(photo.id)}
                        className="absolute top-1 right-1 w-5 h-5 bg-red-900/80 hover:bg-red-700 text-white text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {!isClosed && (
              <div className="space-y-2 pt-1">
                <input
                  type="text"
                  value={photoLabel}
                  onChange={(e) => setPhotoLabel(e.target.value)}
                  placeholder="Label (e.g. Before, After, Damage)…"
                  className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
                <label className={`flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-dashed border-zinc-600 hover:border-violet-500 text-zinc-400 hover:text-violet-300 text-sm cursor-pointer transition-colors ${photoUploading ? "opacity-50 pointer-events-none" : ""}`}>
                  {photoUploading ? "Uploading…" : "+ Add photo"}
                  <input ref={fileInputRef} type="file" accept="image/*" className="sr-only" onChange={handlePhotoUpload} />
                </label>
              </div>
            )}
          </div>

          {/* Diagnostic checklist */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-semibold text-zinc-300">Diagnostic Checklist</h3>
            {checklistItems.length === 0 && (
              <p className="text-xs text-zinc-600 italic">No checklist attached yet</p>
            )}
            {checklistItems.length > 0 && (
              <div className="space-y-1.5">
                {checklistItems.map((item) => (
                  <div key={item.id} className="flex items-start gap-2 py-1">
                    <input
                      type="checkbox"
                      checked={item.checked}
                      onChange={() => handleToggleChecklistItem(item)}
                      className="w-4 h-4 mt-0.5 rounded accent-violet-500 flex-shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <span className={`text-sm ${item.checked ? "text-zinc-500 line-through" : "text-zinc-300"}`}>{item.label}</span>
                      {checklistNoteEdit === item.id ? (
                        <div className="flex items-center gap-2 mt-1">
                          <input
                            type="text"
                            value={checklistNoteValue}
                            onChange={(e) => setChecklistNoteValue(e.target.value)}
                            placeholder="Note…"
                            className="flex-1 px-2 py-1 bg-zinc-800 border border-zinc-700 rounded text-white text-xs focus:outline-none focus:ring-2 focus:ring-violet-500"
                          />
                          <button onClick={() => saveChecklistNote(item.id)} className="text-violet-400 text-xs">✓</button>
                          <button onClick={() => setChecklistNoteEdit(null)} className="text-zinc-500 text-xs">✕</button>
                        </div>
                      ) : (
                        <div className="mt-0.5">
                          {item.note ? (
                            <button onClick={() => { setChecklistNoteEdit(item.id); setChecklistNoteValue(item.note ?? "") }} className="text-xs text-zinc-500 hover:text-zinc-300">
                              {item.note}
                            </button>
                          ) : (
                            <button onClick={() => { setChecklistNoteEdit(item.id); setChecklistNoteValue("") }} className="text-xs text-violet-400 hover:text-violet-300">
                              + Add note
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {checklistTemplates.length > 0 && (
              <div className="flex items-center gap-2 pt-2 border-t border-zinc-800">
                <select
                  value={selectedChecklistTemplateId}
                  onChange={(e) => setSelectedChecklistTemplateId(e.target.value)}
                  className="flex-1 px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                >
                  <option value="">Attach a checklist…</option>
                  {checklistTemplates.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}{t.deviceTypeHint ? ` (${t.deviceTypeHint})` : ""}</option>
                  ))}
                </select>
                <button
                  onClick={handleAttachChecklist}
                  disabled={pending || !selectedChecklistTemplateId}
                  className="px-3 py-1.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs font-medium rounded-lg"
                >
                  Attach
                </button>
              </div>
            )}
          </div>

          {/* Notes */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
            <h3 className="text-sm font-semibold text-zinc-300 mb-3">Notes</h3>
            <div className="space-y-3 mb-4 max-h-64 overflow-y-auto">
              {notes.map((note) => (
                <div key={note.id} className={`p-3 rounded-lg text-sm ${note.isInternal ? "bg-zinc-800 border border-zinc-700" : "bg-teal-950/30 border border-teal-800/40"}`}>
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`text-xs font-medium ${note.isInternal ? "text-zinc-500" : "text-teal-400"}`}>
                      {note.isInternal ? "Internal" : "Customer-visible"}
                    </span>
                    <span className="text-xs text-zinc-600">{formatDateTime(note.createdAt)}</span>
                  </div>
                  <p className="text-zinc-300 whitespace-pre-wrap">{note.content}</p>
                </div>
              ))}
            </div>
            <form onSubmit={handleAddNote} className="space-y-2">
              <textarea value={noteContent} onChange={(e) => setNoteContent(e.target.value)} rows={2}
                placeholder="Add a note…"
                className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 resize-none" />
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 cursor-pointer text-xs text-zinc-400">
                  <input type="checkbox" checked={noteIsInternal} onChange={(e) => setNoteIsInternal(e.target.checked)} className="w-3.5 h-3.5 rounded accent-violet-500" />
                  Internal only
                </label>
                <button type="submit" disabled={pending || !noteContent.trim()}
                  className="px-3 py-1.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs font-medium rounded-lg transition-colors">
                  Add note
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Side column */}
        <div className="space-y-4">
          {/* ETA */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2">
            <h3 className="text-sm font-semibold text-zinc-300">Est. Completion</h3>
            <input
              type="date"
              value={eta}
              onChange={(e) => handleEtaChange(e.target.value)}
              disabled={isClosed}
              className="w-full px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 disabled:opacity-50"
            />
            {eta && <p className="text-xs text-zinc-500">Shown on customer status page</p>}
          </div>

          {/* Time tracking */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-semibold text-zinc-300">Time Logged</h3>
            <div className="flex items-center justify-between">
              {laborEdit ? (
                <div className="flex items-center gap-1">
                  <input
                    type="number" min={0} value={laborInput}
                    onChange={(e) => setLaborInput(e.target.value)}
                    className="w-16 px-2 py-1 bg-zinc-800 border border-zinc-700 rounded text-white text-sm focus:outline-none"
                  />
                  <span className="text-xs text-zinc-500">min</span>
                  <button onClick={saveLaborMinutes} className="text-violet-400 text-xs ml-1">✓</button>
                  <button onClick={() => setLaborEdit(false)} className="text-zinc-500 text-xs ml-1">✕</button>
                </div>
              ) : (
                <button onClick={() => { setLaborEdit(true); setLaborInput(String(totalMinutes)) }}
                  className="text-lg font-bold text-white hover:text-violet-300 transition-colors">
                  {fmtMinutes(totalMinutes)}
                </button>
              )}
              {!isClosed && (
                <button onClick={handleTimerToggle} disabled={pending}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${timerRunning ? "bg-red-900/60 hover:bg-red-800 text-red-300" : "bg-emerald-900/60 hover:bg-emerald-800 text-emerald-300"}`}>
                  {timerRunning ? "Stop timer" : "Start timer"}
                </button>
              )}
            </div>
            {timerRunning && <p className="text-xs text-yellow-500 animate-pulse">Timer running…</p>}
          </div>

          {/* Warranty */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2">
            <h3 className="text-sm font-semibold text-zinc-300">Warranty</h3>
            <div className="flex items-center gap-2">
              <input
                type="number" min={0} value={warrantyDays}
                onChange={(e) => setWarrantyDays(e.target.value)}
                onBlur={() => startTransition(async () => { await updateWarrantyDays(parseInt(warrantyDays) || 0) })}
                className="w-20 px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
              <span className="text-sm text-zinc-500">days</span>
            </div>
            {ticket.warrantyExpiresAt ? (
              <p className="text-xs text-emerald-400">
                Covered until {new Date(ticket.warrantyExpiresAt).toLocaleDateString("en-US")}
              </p>
            ) : (
              <p className="text-xs text-zinc-600">Expiry stamped when ticket is closed</p>
            )}
          </div>

          {/* Repair authorization */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2">
            <h3 className="text-sm font-semibold text-zinc-300">Authorization</h3>
            <div className="flex items-center gap-2">
              {authSigned ? (
                <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-emerald-900/60 text-emerald-300">Signed</span>
              ) : (
                <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-zinc-800 text-zinc-500">Not signed</span>
              )}
            </div>
            <div className="flex gap-2 pt-1">
              <a
                href={`/authorization/${ticket.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 text-center py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs rounded-lg transition-colors"
              >
                Print authorization
              </a>
              <button
                onClick={() => startTransition(async () => {
                  const next = !authSigned
                  const r = await markAuthSigned(next)
                  if (r.success) setAuthSigned(next)
                })}
                disabled={pending}
                className="flex-1 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs rounded-lg transition-colors"
              >
                {authSigned ? "Unmark" : "Mark signed"}
              </button>
            </div>
          </div>

          {/* Device info */}
          {ticket.device && (
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2">
              <h3 className="text-sm font-semibold text-zinc-300">Device</h3>
              <dl className="space-y-1 text-sm">
                <div className="flex justify-between"><dt className="text-zinc-500">Type</dt><dd className="text-zinc-300">{ticket.device.type}</dd></div>
                {ticket.device.brand && <div className="flex justify-between"><dt className="text-zinc-500">Brand</dt><dd className="text-zinc-300">{ticket.device.brand}</dd></div>}
                {ticket.device.model && <div className="flex justify-between"><dt className="text-zinc-500">Model</dt><dd className="text-zinc-300">{ticket.device.model}</dd></div>}
                {ticket.device.serialNumber && <div className="flex justify-between"><dt className="text-zinc-500">S/N</dt><dd className="text-zinc-300 font-mono text-xs">{ticket.device.serialNumber}</dd></div>}
                {ticket.device.customerPassword && (
                  <div className="flex justify-between items-center">
                    <dt className="text-zinc-500">Password</dt>
                    <dd className="text-zinc-300 font-mono text-xs">
                      {showPassword ? ticket.device.customerPassword : "••••••"}
                      <button onClick={() => setShowPassword(!showPassword)} className="ml-2 text-violet-400 text-xs">{showPassword ? "hide" : "show"}</button>
                    </dd>
                  </div>
                )}
              </dl>
              <div className="pt-2">
                <Link href={`/devices/${ticket.device.id}`}
                  className="block text-center py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs rounded-lg transition-colors">
                  Label & QR
                </Link>
              </div>
            </div>
          )}

          {/* Assigned technician */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2">
            <h3 className="text-sm font-semibold text-zinc-300">Assigned To</h3>
            {technicians.length === 0 ? (
              <p className="text-xs text-zinc-500">No techs yet — add them in <a href="/settings" className="text-violet-400 hover:text-violet-300">Settings → Team</a></p>
            ) : (
              <select value={assignedTo?.id ?? ""}
                onChange={(e) => {
                  const techId = e.target.value || null
                  const tech = technicians.find((t) => t.id === techId) ?? null
                  startTransition(async () => { await assignTechnician(techId); setAssignedTo(tech) })
                }}
                className="w-full px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500">
                <option value="">— Unassigned —</option>
                {technicians.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            )}
          </div>

          {/* Quote & invoice */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-semibold text-zinc-300">Quote & Payment</h3>
            <div className="flex items-center justify-between text-sm">
              <span className="text-zinc-500">Quote</span>
              {fieldEdit === "quoteAmount" ? (
                <div className="flex items-center gap-1">
                  <span className="text-zinc-400">$</span>
                  <input type="number" step="0.01" value={fieldValue} onChange={(e) => setFieldValue(e.target.value)}
                    className="w-20 px-2 py-0.5 bg-zinc-800 border border-zinc-600 rounded text-white text-sm focus:outline-none" />
                  <button onClick={saveField} className="text-violet-400 text-xs">✓</button>
                </div>
              ) : (
                <button onClick={() => startEdit("quoteAmount", ticket.quoteAmount ?? quote.quote)} className="text-zinc-300 hover:text-violet-300">
                  {ticket.quoteAmount != null
                    ? formatCurrency(ticket.quoteAmount)
                    : quote.quote != null
                      ? <>{formatCurrency(quote.quote)} <span className="text-zinc-600 text-xs">from lines</span></>
                      : <span className="text-zinc-600 text-xs">Set quote</span>}
                </button>
              )}
            </div>
            {quote.quote != null && (
              <p className="text-xs text-zinc-500">
                Before tax. The customer sees {formatCurrency(quote.total)} with tax.
              </p>
            )}
            {quote.quoteBelowLines && (
              <p className="text-xs text-amber-400">
                The quote is less than the parts &amp; services ({formatCurrency(quote.linesSubtotal)}). The customer is shown the line total.
              </p>
            )}
            {ticket.invoice?.status === "VOID" && (
              <Link href={`/invoices/new?ticketId=${ticket.id}`}
                className="block text-center py-2 bg-violet-700 hover:bg-violet-600 text-white text-sm rounded-lg transition-colors">
                Reissue invoice
              </Link>
            )}
            {ticket.invoice ? (
              <Link href={`/invoices/${ticket.invoice.id}`}
                className="block text-center py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-sm rounded-lg transition-colors">
                Invoice · {ticket.invoice.status} · {formatCurrency(ticket.invoice.total)}
              </Link>
            ) : (
              <Link href={`/invoices/new?ticketId=${ticket.id}`}
                className="block text-center py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-sm rounded-lg transition-colors">
                Create invoice
              </Link>
            )}
          </div>

          {benchSlot}

          {notesSlot}

          {depositsSlot}

          {remindersSlot}
          {workbenchSlot}

          {/* Parts & services */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-300">Parts &amp; Services</h3>
              {!isClosed && (
                <div className="flex gap-3">
                  <button onClick={() => { setShowCustom(!showCustom); setShowAddPart(false) }} className="text-xs text-violet-400 hover:text-violet-300">+ One-off item</button>
                  <button onClick={() => { setShowAddPart(!showAddPart); setShowCustom(false) }} className="text-xs text-violet-400 hover:text-violet-300">+ Add line</button>
                </div>
              )}
            </div>
            {showCustom && (
              <div className="pt-2 space-y-2 border-t border-zinc-800">
                <input value={custom.description} onChange={(e) => setCustom({ ...custom, description: e.target.value })}
                  placeholder="What is it? (not in the catalog)" autoFocus
                  className="w-full px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded text-white text-sm focus:outline-none" />
                <div className="flex gap-2 items-center">
                  <span className="text-zinc-500 text-sm">$</span>
                  <input type="number" step="0.01" min="0" value={custom.price} onChange={(e) => setCustom({ ...custom, price: e.target.value })}
                    placeholder="Price" className="w-24 px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded text-white text-sm text-right focus:outline-none" />
                  <span className="text-zinc-500 text-xs">×</span>
                  <input type="number" min="1" step="1" value={custom.qty} onChange={(e) => setCustom({ ...custom, qty: Math.max(1, parseInt(e.target.value) || 1) })}
                    className="w-14 px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded text-white text-sm text-center focus:outline-none" />
                  <label className="flex items-center gap-1 text-xs text-zinc-400">
                    <input type="checkbox" checked={custom.taxable} onChange={(e) => setCustom({ ...custom, taxable: e.target.checked })} className="accent-violet-500" />
                    Taxable
                  </label>
                </div>
                <div className="flex gap-2">
                  <button onClick={handleAddCustom} disabled={pending || !custom.description.trim() || custom.price === ""}
                    className="flex-1 py-1.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs rounded-lg">Add</button>
                  <button onClick={() => { setShowCustom(false); setCustomError(null) }} className="px-2 py-1.5 bg-zinc-800 text-zinc-400 text-xs rounded-lg">✕</button>
                </div>
                {customError && <p className="text-xs text-red-400">{customError}</p>}
              </div>
            )}
            {ticketParts.length === 0 && !showAddPart && !showCustom && <p className="text-xs text-zinc-600 italic">Nothing added yet</p>}
            {ticketParts.map((tp) => (
              <div key={tp.id} className="flex justify-between text-sm items-center">
                <span className="text-zinc-400">{tp.part.name} ×{tp.quantity}</span>
                <div className="flex items-center gap-2">
                  <span className="text-zinc-300">{formatCurrency(tp.unitPriceAtSale * tp.quantity)}</span>
                  {!isClosed && (
                    <button onClick={() => handleRemovePart(tp)}
                      className="text-zinc-600 hover:text-red-400 text-xs transition-colors">✕</button>
                  )}
                </div>
              </div>
            ))}
            {ticketParts.length > 0 && (
              <div className="pt-2 mt-1 border-t border-zinc-800 space-y-1 text-sm">
                {quote.labor > 0 && (
                  <div className="flex justify-between"><span className="text-zinc-500">Labor (rest of quote)</span><span className="text-zinc-300">{formatCurrency(quote.labor)}</span></div>
                )}
                <div className="flex justify-between"><span className="text-zinc-500">Subtotal</span><span className="text-zinc-300">{formatCurrency(quote.subtotal)}</span></div>
                <div className="flex justify-between"><span className="text-zinc-500">Tax ({taxRate}%)</span><span className="text-zinc-300">{formatCurrency(quote.tax)}</span></div>
                <div className="flex justify-between font-semibold"><span className="text-zinc-300">Total</span><span className="text-white">{formatCurrency(quote.total)}</span></div>
              </div>
            )}
            {showAddPart && (() => {
              const selected = allParts.find((p) => p.id === selectedPartId)
              const isHourly = selected?.kind === "SERVICE" && selected.rateType === "HOURLY"
              return (
                <div className="pt-2 space-y-2 border-t border-zinc-800">
                  <CatalogCombobox
                    allowOutOfStock
                    items={allParts}
                    value={selectedPartId}
                    onChange={(id) => {
                      setSelectedPartId(id)
                      const item = allParts.find((p) => p.id === id)
                      if (item?.kind === "SERVICE" && item.rateType === "HOURLY") {
                        const hrs = Math.round((totalMinutes / 60) * 100) / 100
                        setPartQty(hrs > 0 ? hrs : 1)
                      } else {
                        setPartQty(1)
                      }
                    }}
                  />
                  <div className="flex gap-2 items-center">
                    <input
                      type="number"
                      min={isHourly ? 0.25 : 1}
                      step={isHourly ? 0.25 : 1}
                      value={partQty}
                      onChange={(e) => setPartQty(Math.max(0, parseFloat(e.target.value) || 0))}
                      className="w-16 px-2 py-1.5 bg-zinc-800 border border-zinc-700 rounded text-white text-sm text-center focus:outline-none"
                    />
                    {isHourly && <span className="text-xs text-zinc-500">hrs</span>}
                    <button onClick={handleAddPart} disabled={pending || !selectedPartId || partQty <= 0}
                      className="flex-1 py-1.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs rounded-lg">Add</button>
                    <button onClick={() => { setShowAddPart(false); setPartError(null) }}
                      className="px-2 py-1.5 bg-zinc-800 text-zinc-400 text-xs rounded-lg">✕</button>
                  </div>
                  {isHourly && <p className="text-xs text-zinc-600">Prefilled from {fmtMinutes(totalMinutes)} logged.</p>}
                  {partError && <p className="text-xs text-red-400">{partError}</p>}
                </div>
              )
            })()}
          </div>
        </div>
      </div>
    </div>
  )
}
