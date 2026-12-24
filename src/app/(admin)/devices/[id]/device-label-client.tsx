"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import QRCode from "qrcode"
import { Segmented } from "@/components/segmented"
import { LabelPreview } from "@/components/label-preview"
import { buildLabelHtml, type LabelTemplate, type LabelSize, type LabelData } from "@/lib/label"

type Device = {
  id: string
  type: string
  brand: string | null
  model: string | null
  serialNumber: string | null
  qrToken: string
}

type Customer = { id: string; name: string }

export function DeviceLabelClient({
  device,
  customer,
  businessName,
  businessPhone,
  businessAddress,
  businessEmail,
  baseUrl,
  template,
}: {
  device: Device
  customer: Customer
  businessName: string
  businessPhone: string
  businessAddress: string
  businessEmail: string
  baseUrl: string
  template: LabelTemplate
}) {
  const [qrDataUrl, setQrDataUrl] = useState<string>("")
  const [size, setSize] = useState<LabelSize>(template.defaultSize)

  const scanUrl = `${baseUrl}/status/${device.qrToken}`
  const deviceId = device.qrToken.slice(-6).toUpperCase()

  useEffect(() => {
    QRCode.toDataURL(scanUrl, { width: 240, margin: 1, color: { dark: "#000000", light: "#ffffff" } }).then(setQrDataUrl)
  }, [scanUrl])

  const deviceLabel = [device.brand, device.model].filter(Boolean).join(" ") || device.type
  const data: LabelData = {
    businessName,
    businessPhone,
    businessAddress,
    businessEmail,
    customerName: customer.name,
    deviceLabel,
    serialNumber: device.serialNumber,
    deviceId,
    scanUrl,
    qrDataUrl,
  }

  function handlePrint() {
    const win = window.open("", "_blank")
    if (!win) return
    win.document.write(buildLabelHtml(template, size, data))
    win.document.close()
  }

  return (
    <div className="space-y-6">
      <p className="text-xs text-zinc-500">
        Permanent device tag — print once and leave it on the device; the QR always opens this device&apos;s current status.
        Edit which fields appear in{" "}
        <Link href="/settings" className="text-violet-400 hover:text-violet-300">Settings → Label</Link>.
      </p>

      <div>
        <label className="block text-xs font-medium text-zinc-400 mb-1">Label size</label>
        <Segmented
          value={size}
          onChange={(v) => setSize(v as LabelSize)}
          options={[{ value: "4x2", label: "4 × 2 in" }, { value: "4x6", label: "4 × 6 in" }]}
        />
      </div>

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
        <h2 className="text-sm font-semibold text-zinc-300 mb-4">Label Preview</h2>
        <LabelPreview template={template} size={size} data={data} />
      </div>

      <button
        onClick={handlePrint}
        disabled={!qrDataUrl}
        className="w-full py-2.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-sm font-medium rounded-lg transition-colors"
      >
        Print device tag ({size === "4x2" ? "4×2" : "4×6"})
      </button>

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
        <h3 className="text-xs font-semibold text-zinc-400 mb-1">QR Scan URL (permanent)</h3>
        <p className="text-xs text-zinc-500 font-mono break-all">{scanUrl}</p>
      </div>
    </div>
  )
}
