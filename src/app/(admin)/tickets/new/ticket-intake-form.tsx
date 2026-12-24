"use client"

import { useState, useEffect, useTransition, useRef } from "react"
import { Segmented } from "@/components/segmented"
import { TextCombobox } from "@/components/text-combobox"
import { brandsForType } from "@/lib/catalog-data"
import { ReferralSourceSelect } from "@/components/referral-source-select"
import { appendProblem } from "@/lib/common-problems"

type PastDevice = { id: string; type: string; brand: string | null; model: string | null; serialNumber: string | null; hasPassword: boolean }
type Customer = { id: string; name: string; phone: string | null; devices?: PastDevice[] }
type ChecklistTemplateOption = { id: string; name: string; deviceTypeHint: string | null }

export function TicketIntakeForm({
  customers,
  preselectedCustomer,
  deviceTypes,
  conditionNoteOptions,
  checklistTemplates = [],
  referralSources = [],
  commonProblems = [],
  action,
}: {
  customers: Customer[]
  preselectedCustomer: Customer | null
  deviceTypes: string[]
  conditionNoteOptions: string[]
  checklistTemplates?: ChecklistTemplateOption[]
  referralSources?: { id: string; name: string }[]
  commonProblems?: string[]
  action: (fd: FormData) => Promise<{ error?: string } | void>
}) {
  const [step, setStep] = useState(1)
  const [useExisting, setUseExisting] = useState(!!preselectedCustomer)
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(preselectedCustomer)
  const [searchQ, setSearchQ] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [phoneMatch, setPhoneMatch] = useState<Customer | null>(null)
  const [newFirstName, setNewFirstName] = useState("")
  const [newLastName, setNewLastName] = useState("")
  const [newPhone, setNewPhone] = useState("")

  // New customers require first + last name and at least a 7-digit phone.
  const newCustomerValid =
    newFirstName.trim() !== "" && newLastName.trim() !== "" && newPhone.replace(/\D/g, "").length >= 7

  const [deviceType, setDeviceType] = useState(deviceTypes[0] ?? "Other")
  const [brand, setBrand] = useState("")
  const [model, setModel] = useState("")
  const [modelSuggestions, setModelSuggestions] = useState<string[]>([])
  const [serial, setSerial] = useState("")
  const [serialNotFound, setSerialNotFound] = useState(false)
  const [conditionText, setConditionText] = useState("")
  const [issueTitle, setIssueTitle] = useState("")
  const [issueText, setIssueText] = useState("")
  const [devicePassword, setDevicePassword] = useState("")
  const [showPin, setShowPin] = useState(false)
  const [showPwGate, setShowPwGate] = useState(false)
  const passwordRef = useRef<HTMLInputElement>(null)
  const [checklistTemplateId, setChecklistTemplateId] = useState("")
  const [existingDevice, setExistingDevice] = useState<PastDevice | null>(null)
  // A returning customer's earlier devices, newest first (only once one is picked).
  const pastDevices = useExisting ? selectedCustomer?.devices ?? [] : []
  // Only counts while it belongs to the customer currently selected.
  const pastDevice = existingDevice && pastDevices.some((d) => d.id === existingDevice.id) ? existingDevice : null
  const deviceLabel = (d: PastDevice) => [d.brand, d.model].filter(Boolean).join(" ") || d.type

  const filteredCustomers = customers.filter(
    (c) =>
      c.name.toLowerCase().includes(searchQ.toLowerCase()) ||
      (c.phone && c.phone.includes(searchQ))
  )

  // Load model suggestions (history + seeds) whenever the brand changes.
  useEffect(() => {
    const b = brand.trim()
    if (!b) { setModelSuggestions([]); return }
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/device-models?brand=${encodeURIComponent(b)}`)
        const data = await res.json()
        setModelSuggestions(data.models ?? [])
      } catch { setModelSuggestions([]) }
    }, 250)
    return () => clearTimeout(t)
  }, [brand])

  function addConditionNote(note: string) {
    setConditionText((prev) => {
      const parts = prev.split(/,\s*/).map((s) => s.trim()).filter(Boolean)
      if (parts.includes(note)) return prev
      return prev ? `${prev}, ${note}` : note
    })
  }

  function toggleSerialNotFound() {
    setSerialNotFound((prev) => {
      const next = !prev
      setSerial(next ? "Not found" : "")
      return next
    })
  }

  function goToIssue() {
    if (!devicePassword.trim() && !pastDevice?.hasPassword) { setShowPwGate(true); return }
    // Default to a checklist matching the chosen device type, if one exists
    // and the tech hasn't already picked something else.
    if (!checklistTemplateId) {
      const match = checklistTemplates.find((t) => t.deviceTypeHint?.toLowerCase() === deviceType.toLowerCase())
      if (match) setChecklistTemplateId(match.id)
    }
    setStep(3)
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      const result = await action(fd)
      if (result?.error) setError(result.error)
    })
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-6"
      // Stop Enter (incl. handheld-scanner Enter) from submitting on steps 1-2.
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          const el = e.target as HTMLElement
          if (el.tagName !== "TEXTAREA" && step !== 3) e.preventDefault()
        }
      }}
    >
      {/* Step indicator */}
      <div className="flex items-center gap-2 text-xs">
        {[1, 2, 3].map((s) => (
          <div key={s} className="flex items-center gap-2">
            <span className={`w-6 h-6 rounded-full flex items-center justify-center font-bold ${
              s === step ? "bg-violet-600 text-white" : s < step ? "bg-emerald-600 text-white" : "bg-zinc-700 text-zinc-400"
            }`}>
              {s < step ? "✓" : s}
            </span>
            <span className={s === step ? "text-zinc-200" : "text-zinc-500"}>
              {s === 1 ? "Customer" : s === 2 ? "Device" : "Issue"}
            </span>
            {s < 3 && <span className="text-zinc-700">—</span>}
          </div>
        ))}
      </div>

      {/* ── STEP 1: Customer ── */}
      <div className={step === 1 ? "space-y-4" : "hidden"}>
        <div className="flex gap-2">
          <button type="button" onClick={() => setUseExisting(true)}
            className={`flex-1 py-2 text-sm rounded-lg border transition-colors ${
              useExisting ? "border-violet-500 bg-violet-950/40 text-violet-300" : "border-zinc-700 text-zinc-400 hover:border-zinc-600"
            }`}>
            Existing customer
          </button>
          <button type="button" onClick={() => { setUseExisting(false); setSelectedCustomer(null) }}
            className={`flex-1 py-2 text-sm rounded-lg border transition-colors ${
              !useExisting ? "border-violet-500 bg-violet-950/40 text-violet-300" : "border-zinc-700 text-zinc-400 hover:border-zinc-600"
            }`}>
            New customer
          </button>
        </div>

        {/* Existing customer picker */}
        <div className={useExisting ? "space-y-2" : "hidden"}>
          <input
            placeholder="Search by name or phone…"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
          />
          <div className="max-h-48 overflow-y-auto space-y-1">
            {filteredCustomers.map((c) => (
              <button key={c.id} type="button" onClick={() => { setSelectedCustomer(c); setExistingDevice(null) }}
                className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors ${
                  selectedCustomer?.id === c.id ? "bg-violet-600 text-white" : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                }`}>
                {c.name}
                {c.phone && <span className="ml-2 text-xs opacity-60">{c.phone}</span>}
              </button>
            ))}
          </div>
          {selectedCustomer && <input type="hidden" name="customerId" value={selectedCustomer.id} />}
        </div>

        {/* New customer fields */}
        <div className={!useExisting ? "space-y-3" : "hidden"}>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-1">First name <span className="text-red-400">*</span></label>
              <input name="newCustomerFirstName" value={newFirstName} onChange={(e) => setNewFirstName(e.target.value)} className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-1">Last name <span className="text-red-400">*</span></label>
              <input name="newCustomerLastName" value={newLastName} onChange={(e) => setNewLastName(e.target.value)} className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-1">Phone <span className="text-red-400">*</span></label>
              <input
                name="newCustomerPhone"
                type="tel"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                onBlur={async (e) => {
                  const phone = e.target.value.trim()
                  if (phone.length < 7) { setPhoneMatch(null); return }
                  const res = await fetch(`/api/customers/check-phone?phone=${encodeURIComponent(phone)}`)
                  const data = await res.json()
                  setPhoneMatch(data.match)
                }}
              />
              {phoneMatch && (
                <div className="mt-1.5 flex items-center gap-2 text-xs bg-yellow-950/40 border border-yellow-700/40 rounded-lg px-3 py-2 text-yellow-300">
                  <span>⚠ Phone matches existing customer: <strong>{phoneMatch.name}</strong></span>
                  <button
                    type="button"
                    onClick={() => { setUseExisting(true); setSelectedCustomer(phoneMatch); setPhoneMatch(null) }}
                    className="ml-auto text-yellow-200 underline whitespace-nowrap"
                  >
                    Use existing →
                  </button>
                </div>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-400 mb-1">Email</label>
              <input name="newCustomerEmail" type="email" className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500" />
            </div>
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" name="newCustomerSmsOptIn" className="w-4 h-4 rounded accent-violet-500" />
            <span className="text-sm text-zinc-400">SMS opt-in</span>
          </label>
          <ReferralSourceSelect name="newCustomerReferralSourceId" options={referralSources} />
        </div>

        <button type="button" onClick={() => setStep(2)}
          disabled={useExisting ? !selectedCustomer : !newCustomerValid}
          className="w-full py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-sm font-medium rounded-lg transition-colors">
          Next: Device →
        </button>
      </div>

      {/* ── STEP 2: Device ── */}
      <div className={step === 2 ? "space-y-4" : "hidden"}>
        {pastDevices.length > 0 && (
          <div>
            <label className="block text-sm font-medium text-zinc-400 mb-1">Brought this in before?</label>
            <div className="space-y-1">
              {pastDevices.map((d) => (
                <button key={d.id} type="button" onClick={() => setExistingDevice(existingDevice?.id === d.id ? null : d)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors ${
                    existingDevice?.id === d.id ? "bg-violet-600 text-white" : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                  }`}>
                  {deviceLabel(d)}
                  <span className="ml-2 text-xs opacity-60">{d.type}{d.serialNumber ? ` · S/N ${d.serialNumber}` : ""}</span>
                </button>
              ))}
            </div>
            <p className="text-xs text-zinc-600 mt-1">
              {pastDevice ? "Using this device. Tap it again to enter a different one." : "Or enter a new device below."}
            </p>
            {pastDevice && <input type="hidden" name="existingDeviceId" value={pastDevice.id} />}
          </div>
        )}
        <div className={pastDevice ? "hidden" : "space-y-4"}>
        <div>
          <label className="block text-sm font-medium text-zinc-400 mb-1">Device type <span className="text-red-400">*</span></label>
          <Segmented
            name="deviceType"
            value={deviceType}
            onChange={setDeviceType}
            options={deviceTypes.map((t) => ({ value: t, label: t }))}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-zinc-400 mb-1">Brand</label>
            <TextCombobox name="deviceBrand" value={brand} onChange={(v) => { setBrand(v); setModel("") }} suggestions={brandsForType(deviceType)} placeholder="Dell, Apple, HP…" />
          </div>
          <div>
            <label className="block text-sm font-medium text-zinc-400 mb-1">Model</label>
            <TextCombobox name="deviceModel" value={model} onChange={setModel} suggestions={modelSuggestions} placeholder={brand ? "Start typing…" : "Choose a brand first"} disabled={!brand} />
          </div>
        </div>
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-sm font-medium text-zinc-400">Serial number</label>
            <label className="flex items-center gap-1.5 cursor-pointer text-xs text-zinc-500">
              <input type="checkbox" checked={serialNotFound} onChange={toggleSerialNotFound} className="w-3.5 h-3.5 rounded accent-violet-500" />
              No serial / not found
            </label>
          </div>
          <input
            name="serialNumber"
            value={serial}
            readOnly={serialNotFound}
            onChange={(e) => setSerial(e.target.value)}
            placeholder="Scan or type the serial number"
            className={`w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 ${serialNotFound ? "opacity-60" : ""}`}
          />
          <p className="text-xs text-zinc-600 mt-1">A handheld scanner types into this field automatically.</p>
        </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-zinc-400 mb-1">Condition notes</label>
          {conditionNoteOptions.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-2">
              {conditionNoteOptions.map((n) => (
                <button key={n} type="button" onClick={() => addConditionNote(n)}
                  className="px-2 py-0.5 text-xs rounded-full border border-zinc-700 text-zinc-400 hover:border-violet-500 hover:text-violet-300 transition-colors">
                  + {n}
                </button>
              ))}
            </div>
          )}
          <textarea name="conditionNotes" rows={2} value={conditionText} onChange={(e) => setConditionText(e.target.value)}
            placeholder="Scratches, missing keys, cracked screen…" className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 resize-none" />
        </div>
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-sm font-medium text-zinc-400">Device password / PIN</label>
            <button type="button" onClick={() => setShowPin(!showPin)} className="text-xs text-violet-400 hover:text-violet-300">
              {showPin ? "hide" : "show"}
            </button>
          </div>
          {/* Masked so it isn't read off the counter screen. A text field with a
              masking style, not type="password", so browsers don't offer to
              save the customer's code as one of the shop's passwords. */}
          <input ref={passwordRef} name="customerPassword" type="text" autoComplete="off" value={devicePassword} onChange={(e) => setDevicePassword(e.target.value)}
            style={showPin ? undefined : ({ WebkitTextSecurity: "disc" } as React.CSSProperties)}
            placeholder={pastDevice?.hasPassword ? "Saved from last time. Type a new one only if it changed" : "Needed for diagnosis"} className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500" />
        </div>
        <div className="flex gap-3">
          <button type="button" onClick={() => setStep(1)} className="flex-1 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-sm rounded-lg transition-colors">← Back</button>
          <button type="button" onClick={goToIssue} className="flex-1 py-2 bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium rounded-lg transition-colors">Next: Issue →</button>
        </div>
      </div>

      {/* ── STEP 3: Issue ── */}
      <div className={step === 3 ? "space-y-4" : "hidden"}>
        <div>
          <label className="block text-sm font-medium text-zinc-400 mb-1">Issue title <span className="text-red-400">*</span></label>
          <input name="title" value={issueTitle} onChange={(e) => setIssueTitle(e.target.value)} placeholder="Won't boot, cracked screen, virus removal…"
            className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500" />
        </div>
        <div>
          <label className="block text-sm font-medium text-zinc-400 mb-1">Reported issue</label>
          {commonProblems.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-2" data-testid="common-problems">
              {commonProblems.map((p) => (
                <button key={p} type="button"
                  onClick={() => { setIssueText((t) => appendProblem(t, p)); setIssueTitle((t) => t.trim() ? t : p) }}
                  className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded-full text-xs text-zinc-300">
                  {p}
                </button>
              ))}
            </div>
          )}
          <textarea name="reportedIssue" value={issueText} onChange={(e) => setIssueText(e.target.value)} rows={3} placeholder="Customer's description of the problem…"
            className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 resize-none" />
        </div>
        <div>
          <label className="block text-sm font-medium text-zinc-400 mb-1">Initial notes (optional)</label>
          <textarea name="initialNotes" rows={2}
            className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 resize-none" />
        </div>

        {checklistTemplates.length > 0 && (
          <div>
            <label className="block text-sm font-medium text-zinc-400 mb-1">Diagnostic checklist (optional)</label>
            <input type="hidden" name="checklistTemplateId" value={checklistTemplateId} />
            <select
              value={checklistTemplateId}
              onChange={(e) => setChecklistTemplateId(e.target.value)}
              className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
            >
              <option value="">— None —</option>
              {checklistTemplates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}{t.deviceTypeHint ? ` (${t.deviceTypeHint})` : ""}
                </option>
              ))}
            </select>
            <p className="text-xs text-zinc-600 mt-1">Attaches a checkable inspection list to the ticket, printable on the authorization form.</p>
          </div>
        )}

        {error && (
          <p className="text-sm text-red-400 bg-red-950/40 border border-red-800 rounded-lg px-3 py-2">{error}</p>
        )}

        <div className="flex gap-3">
          <button type="button" onClick={() => setStep(2)} className="flex-1 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-sm rounded-lg transition-colors">← Back</button>
          <button type="submit" disabled={pending}
            className="flex-1 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors">
            {pending ? "Creating…" : "Create ticket"}
          </button>
        </div>
      </div>

      {/* Password gate modal */}
      {showPwGate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 w-full max-w-sm space-y-4">
            <div>
              <h3 className="text-base font-semibold text-white">Device password / PIN?</h3>
              <p className="text-sm text-zinc-400 mt-1">Many repairs need the customer&apos;s password or PIN to diagnose. Did you collect it?</p>
            </div>
            <div className="flex flex-col gap-2">
              <button type="button" onClick={() => { setShowPwGate(false); passwordRef.current?.focus() }}
                className="w-full py-2 bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium rounded-lg transition-colors">
                Add it now
              </button>
              <button type="button" onClick={() => { setShowPwGate(false); setStep(3) }}
                className="w-full py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-sm rounded-lg transition-colors">
                Not needed — continue
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  )
}
