// Shared label/template model used by the Settings editor, the device label
// page preview, and the print output so they never drift apart.

export type LabelSize = "4x2" | "4x6"
export type QrSize = "S" | "M" | "L"

export type LabelFields = {
  businessName: boolean
  businessPhone: boolean
  businessAddress: boolean
  businessEmail: boolean
  customerName: boolean
  device: boolean
  serial: boolean
  deviceId: boolean
  deviceTagCaption: boolean
  scanNote: boolean
  scanUrl: boolean
}

// Per-field text-size multipliers (1 = default). Keyed by field name, plus
// "businessName" and "customLine".
export type LabelScales = Record<string, number>

export type LabelTemplate = {
  defaultSize: LabelSize
  qrSize: QrSize
  fields: LabelFields
  scales: LabelScales
  customLine: string
}

// Base font size (px) for each text element, per label size.
const BASE_FONT: Record<string, [four2: number, four6: number]> = {
  businessName: [15, 20],
  businessPhone: [8, 10],
  businessAddress: [8, 10],
  businessEmail: [8, 10],
  customerName: [12, 14],
  device: [8, 11],
  serial: [8, 11],
  deviceId: [16, 22],
  deviceTagCaption: [7, 10],
  scanNote: [7, 10],
  scanUrl: [7, 9],
  customLine: [7, 10],
}

export function fieldFontPx(field: string, size: LabelSize, t: LabelTemplate): number {
  const base = BASE_FONT[field] ?? [10, 12]
  const px = (size === "4x2" ? base[0] : base[1]) * (t.scales[field] ?? 1)
  return Math.round(px)
}

export const DEFAULT_LABEL_TEMPLATE: LabelTemplate = {
  defaultSize: "4x2",
  qrSize: "M",
  fields: {
    businessName: true,
    businessPhone: true,
    businessAddress: false,
    businessEmail: false,
    customerName: true,
    device: true,
    serial: true,
    deviceId: true,
    deviceTagCaption: true,
    scanNote: true,
    scanUrl: true,
  },
  scales: {},
  customLine: "",
}

export function parseLabelTemplate(json?: string | null): LabelTemplate {
  if (!json) return DEFAULT_LABEL_TEMPLATE
  try {
    const p = JSON.parse(json)
    return {
      defaultSize: p.defaultSize === "4x6" ? "4x6" : "4x2",
      qrSize: (["S", "M", "L"] as const).includes(p.qrSize) ? p.qrSize : "M",
      fields: { ...DEFAULT_LABEL_TEMPLATE.fields, ...(p.fields ?? {}) },
      scales: { ...DEFAULT_LABEL_TEMPLATE.scales, ...(p.scales ?? {}) },
      customLine: typeof p.customLine === "string" ? p.customLine : "",
    }
  } catch {
    return DEFAULT_LABEL_TEMPLATE
  }
}

export type LabelData = {
  businessName: string
  businessPhone: string
  businessAddress: string
  businessEmail: string
  customerName: string
  deviceLabel: string
  serialNumber: string | null
  deviceId: string
  scanUrl: string
  qrDataUrl: string
}

/** QR edge length in inches for a given label + QR size. */
export function qrInches(size: LabelSize, qr: QrSize): number {
  if (size === "4x2") return qr === "S" ? 1.1 : qr === "L" ? 1.5 : 1.3
  return qr === "S" ? 1.3 : qr === "L" ? 1.9 : 1.6
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

function infoLines(t: LabelTemplate, d: LabelData): string {
  const L: string[] = []
  if (t.fields.customerName) L.push(`<h2>${esc(d.customerName)}</h2>`)
  if (t.fields.device) L.push(`<p>${esc(d.deviceLabel)}</p>`)
  if (t.fields.serial && d.serialNumber) L.push(`<p>S/N: ${esc(d.serialNumber)}</p>`)
  if (t.fields.deviceId) L.push(`<div class="code">${esc(d.deviceId)}</div>`)
  if (t.fields.deviceTagCaption) L.push(`<p class="tag">Device tag</p>`)
  if (t.customLine.trim()) L.push(`<p class="tag">${esc(t.customLine.trim())}</p>`)
  return L.join("")
}

/** Build a complete, printable HTML document for a label. */
export function buildLabelHtml(t: LabelTemplate, size: LabelSize, d: LabelData): string {
  const qrIn = qrInches(size, t.qrSize)
  const contactParts: string[] = []
  if (t.fields.businessPhone && d.businessPhone) contactParts.push(d.businessPhone)
  if (t.fields.businessAddress && d.businessAddress) contactParts.push(d.businessAddress)
  if (t.fields.businessEmail && d.businessEmail) contactParts.push(d.businessEmail)
  const contactLine = contactParts.length ? `<div class="contact">${esc(contactParts.join("  ·  "))}</div>` : ""
  const nameLine = t.fields.businessName ? `<div class="biz">${esc(d.businessName)}</div>` : ""
  const biz = (nameLine || contactLine) ? `<div class="header">${nameLine}${contactLine}</div>` : ""
  const qrBlock = `<div class="qr"><img src="${d.qrDataUrl}" alt="QR" style="width:${qrIn}in;height:${qrIn}in;" />${t.fields.scanNote ? `<div class="scan-note">Scan to track</div>` : ""}</div>`
  const footer = t.fields.scanUrl ? `<div class="footer">${esc(d.scanUrl)}</div>` : ""

  const css =
    size === "4x2"
      ? `
        @page { size: 4in 2in; margin: 0; }
        body { width: 4in; height: 2in; }
        .label { width: 4in; height: 2in; padding: 0.1in; display: flex; flex-direction: column; border: 1px solid #ccc; }
        .header { text-align: center; border-bottom: 2px solid #000; padding-bottom: 3px; margin-bottom: 4px; }
        .biz { font-size: 15px; font-weight: bold; letter-spacing: 0.5px; }
        .contact { font-size: 8px; color: #444; margin-top: 1px; }
        .top { display: flex; gap: 0.1in; flex: 1; align-items: flex-start; min-height: 0; }
        .info { flex: 1; min-width: 0; }
        .info h2 { font-size: 12px; font-weight: bold; margin-top: 1px; }
        .info p { font-size: 8px; color: #333; margin: 1px 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .info .code { font-size: 16px; font-weight: bold; letter-spacing: 2px; margin-top: 2px; }
        .info .tag { font-size: 7px; color: #777; }
        .scan-note { font-size: 7px; text-align: center; color: #555; }
        .footer { font-size: 7px; color: #555; border-top: 1px solid #ccc; padding-top: 2px; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      `
      : `
        @page { size: 4in 6in; margin: 0; }
        body { width: 4in; height: 6in; }
        .label { width: 4in; height: 6in; padding: 0.2in; display: flex; flex-direction: column; gap: 0.1in; border: 1px solid #ccc; }
        .header { text-align: center; border-bottom: 3px solid #000; padding-bottom: 0.08in; margin-bottom: 0.12in; }
        .biz { font-size: 20px; font-weight: bold; letter-spacing: 0.5px; }
        .contact { font-size: 10px; color: #444; margin-top: 2px; }
        .row { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.15in; }
        .info { flex: 1; }
        .info h2 { font-size: 14px; font-weight: bold; margin-bottom: 0.08in; }
        .info p { font-size: 11px; color: #333; margin: 2px 0; }
        .info .code { font-size: 22px; font-weight: bold; letter-spacing: 2px; margin: 0.1in 0; }
        .info .tag { font-size: 10px; color: #777; }
        .scan-note { font-size: 10px; text-align: center; color: #555; margin-top: 0.05in; }
        .footer { font-size: 9px; color: #555; border-top: 1px solid #ccc; padding-top: 0.08in; margin-top: auto; word-break: break-all; }
      `

  const body =
    size === "4x2"
      ? `<div class="label">${biz}<div class="top"><div class="info">${infoLines(t, d)}</div>${qrBlock}</div>${footer}</div>`
      : `<div class="label">${biz}<div class="row"><div class="info">${infoLines(t, d)}</div>${qrBlock}</div>${footer}</div>`

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Device Tag — ${esc(d.deviceId)}</title>
<style>* { margin:0; padding:0; box-sizing:border-box; } body { font-family:'Courier New', monospace; } ${css}</style>
</head><body>${body}
<script>window.onload = () => { window.print(); }<\/script></body></html>`
}
