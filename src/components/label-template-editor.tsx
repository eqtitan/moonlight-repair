"use client"

import { useState, useEffect, useTransition } from "react"
import QRCode from "qrcode"
import { Segmented } from "@/components/segmented"
import { LabelPreview } from "@/components/label-preview"
import { saveLabelTemplateAction } from "@/app/(admin)/settings/actions"
import {
  type LabelTemplate,
  type LabelSize,
  type QrSize,
  type LabelData,
  type LabelFields,
} from "@/lib/label"

const FIELD_LABELS: { key: keyof LabelFields; label: string }[] = [
  { key: "businessName", label: "Business name" },
  { key: "businessPhone", label: "Business phone" },
  { key: "businessAddress", label: "Business address" },
  { key: "businessEmail", label: "Business email" },
  { key: "customerName", label: "Customer name" },
  { key: "device", label: "Device (brand/model)" },
  { key: "serial", label: "Serial number" },
  { key: "deviceId", label: "Device ID" },
  { key: "deviceTagCaption", label: "“Device tag” caption" },
  { key: "scanNote", label: "“Scan to track” caption" },
  { key: "scanUrl", label: "Scan URL footer" },
]

export function LabelTemplateEditor({
  initial,
  businessName,
  businessPhone,
  businessAddress,
  businessEmail,
}: {
  initial: LabelTemplate
  businessName: string
  businessPhone: string
  businessAddress: string
  businessEmail: string
}) {
  const [template, setTemplate] = useState<LabelTemplate>(initial)
  const [qrDataUrl, setQrDataUrl] = useState("")
  const [pending, startTransition] = useTransition()
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    QRCode.toDataURL("https://example.com/status/SAMPLE", { width: 240, margin: 1 }).then(setQrDataUrl)
  }, [])

  const sample: LabelData = {
    businessName: businessName || "Your Shop",
    businessPhone: businessPhone || "(555) 555-0199",
    businessAddress: businessAddress || "123 Main St, Anytown",
    businessEmail: businessEmail || "shop@example.com",
    customerName: "Jane Smith",
    deviceLabel: 'Apple MacBook Pro 14"',
    serialNumber: "C02XK1ABCDEF",
    deviceId: "A1B2C3",
    scanUrl: "http://your-server-ip:7070/status/sample",
    qrDataUrl,
  }

  function setField(key: keyof LabelFields, value: boolean) {
    setTemplate((t) => ({ ...t, fields: { ...t.fields, [key]: value } }))
  }

  function save() {
    startTransition(async () => {
      await saveLabelTemplateAction(JSON.stringify(template))
      setSaved(true)
      setTimeout(() => setSaved(false), 2500)
    })
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Controls */}
      <div className="space-y-4">
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-semibold text-zinc-200">Default size</h3>
          <Segmented
            value={template.defaultSize}
            onChange={(v) => setTemplate((t) => ({ ...t, defaultSize: v as LabelSize }))}
            options={[{ value: "4x2", label: "4 × 2 in" }, { value: "4x6", label: "4 × 6 in" }]}
          />
          <h3 className="text-sm font-semibold text-zinc-200 pt-1">QR size</h3>
          <Segmented
            value={template.qrSize}
            onChange={(v) => setTemplate((t) => ({ ...t, qrSize: v as QrSize }))}
            options={[{ value: "S", label: "Small" }, { value: "M", label: "Medium" }, { value: "L", label: "Large" }]}
          />
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2">
          <h3 className="text-sm font-semibold text-zinc-200">Fields shown</h3>
          {FIELD_LABELS.map(({ key, label }) => (
            <label key={key} className="flex items-center gap-2 cursor-pointer text-sm text-zinc-400">
              <input
                type="checkbox"
                checked={template.fields[key]}
                onChange={(e) => setField(key, e.target.checked)}
                className="w-4 h-4 rounded accent-violet-500"
              />
              {label}
            </label>
          ))}
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2">
          <h3 className="text-sm font-semibold text-zinc-200">Custom line (optional)</h3>
          <input
            value={template.customLine}
            onChange={(e) => setTemplate((t) => ({ ...t, customLine: e.target.value }))}
            placeholder="e.g. Handle with care · Backups not guaranteed"
            className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
          />
        </div>

        <button
          onClick={save}
          disabled={pending}
          className="px-4 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"
        >
          {pending ? "Saving…" : saved ? "Saved!" : "Save template"}
        </button>
      </div>

      {/* Live preview */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
        <h3 className="text-sm font-semibold text-zinc-300 mb-1">Live preview</h3>
        <p className="text-xs text-zinc-500 mb-4">Sample data · {template.defaultSize === "4x2" ? "4 × 2 in" : "4 × 6 in"}</p>
        <LabelPreview template={template} size={template.defaultSize} data={sample} scale={template.defaultSize === "4x2" ? 90 : 70} />
      </div>
    </div>
  )
}
