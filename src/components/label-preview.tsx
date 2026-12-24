"use client"

import { qrInches, type LabelTemplate, type LabelSize, type LabelData } from "@/lib/label"

// On-screen preview that mirrors buildLabelHtml. scale = px per inch.
export function LabelPreview({
  template,
  size,
  data,
  scale = 80,
}: {
  template: LabelTemplate
  size: LabelSize
  data: LabelData
  scale?: number
}) {
  const w = 4 * scale
  const h = (size === "4x2" ? 2 : 6) * scale
  const qrPx = qrInches(size, template.qrSize) * scale
  const f = template.fields
  const big = size === "4x6"

  const info = (
    <>
      {f.customerName && <div className="font-bold truncate" style={{ fontSize: big ? 16 : 12 }}>{data.customerName}</div>}
      {f.device && <div className="text-gray-600 truncate" style={{ fontSize: big ? 12 : 10 }}>{data.deviceLabel}</div>}
      {f.serial && data.serialNumber && <div className="text-gray-600 truncate" style={{ fontSize: big ? 11 : 9 }}>S/N: {data.serialNumber}</div>}
      {f.deviceId && <div className="font-bold tracking-widest" style={{ fontSize: big ? 26 : 18, marginTop: 4 }}>{data.deviceId}</div>}
      {f.deviceTagCaption && <div className="text-gray-500" style={{ fontSize: 9 }}>Device tag</div>}
      {template.customLine.trim() && <div className="text-gray-500" style={{ fontSize: 9 }}>{template.customLine.trim()}</div>}
    </>
  )

  const contactParts: string[] = []
  if (f.businessPhone && data.businessPhone) contactParts.push(data.businessPhone)
  if (f.businessAddress && data.businessAddress) contactParts.push(data.businessAddress)
  if (f.businessEmail && data.businessEmail) contactParts.push(data.businessEmail)
  const showHeader = f.businessName || contactParts.length > 0
  const header = showHeader ? (
    <div
      className={`text-center ${big ? "border-b-[3px]" : "border-b-2"} border-black`}
      style={{ paddingBottom: big ? 6 : 3, marginBottom: big ? 10 : 4 }}
    >
      {f.businessName && <div className="font-bold tracking-wide" style={{ fontSize: big ? 20 : 15 }}>{data.businessName}</div>}
      {contactParts.length > 0 && (
        <div className="text-gray-600" style={{ fontSize: big ? 10 : 8, marginTop: 1 }}>{contactParts.join("  ·  ")}</div>
      )}
    </div>
  ) : null

  const qr = (
    <div className="flex flex-col items-center flex-shrink-0">
      {data.qrDataUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={data.qrDataUrl} alt="QR" style={{ width: qrPx, height: qrPx }} />
      ) : (
        <div style={{ width: qrPx, height: qrPx }} className="bg-gray-100" />
      )}
      {f.scanNote && <span className="text-gray-500" style={{ fontSize: 9 }}>Scan to track</span>}
    </div>
  )

  return (
    <div
      className="bg-white text-black rounded-lg mx-auto overflow-hidden"
      style={{ width: w, height: h, padding: 8, fontFamily: "'Courier New', monospace" }}
    >
      {size === "4x2" ? (
        <div className="flex flex-col h-full">
          {header}
          <div className="flex gap-2 flex-1 min-h-0">
            <div className="flex-1 min-w-0">{info}</div>
            {qr}
          </div>
          {f.scanUrl && <div className="text-gray-500 border-t border-gray-300 truncate" style={{ fontSize: 8, paddingTop: 2, marginTop: 2 }}>{data.scanUrl}</div>}
        </div>
      ) : (
        <div className="flex flex-col h-full">
          {header}
          <div className="flex gap-3">
            <div className="flex-1 min-w-0">{info}</div>
            {qr}
          </div>
          {f.scanUrl && <div className="text-gray-500 border-t border-gray-300 mt-auto break-all" style={{ fontSize: 9, paddingTop: 6 }}>{data.scanUrl}</div>}
        </div>
      )}
    </div>
  )
}
