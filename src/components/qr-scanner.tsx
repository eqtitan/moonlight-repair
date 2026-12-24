"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"

export function QrScannerButton() {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        title="Scan QR code"
        className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 bg-zinc-800 hover:bg-zinc-700 rounded-lg transition-colors"
      >
        <ScanIcon />
        Scan QR
      </button>
      {open && <QrScannerModal onClose={() => setOpen(false)} />}
    </>
  )
}

function QrScannerModal({ onClose }: { onClose: () => void }) {
  const scannerRef = useRef<import("html5-qrcode").Html5Qrcode | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [scanned, setScanned] = useState(false)

  useEffect(() => {
    let stopped = false

    async function startScanner() {
      try {
        const { Html5Qrcode } = await import("html5-qrcode")
        const scanner = new Html5Qrcode("qr-reader")
        scannerRef.current = scanner

        await scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText) => {
            if (stopped) return
            stopped = true
            setScanned(true)
            scanner.stop().catch(() => {})

            // Extract ticket code from URL or treat as-is
            const match = decodedText.match(/\/status\/([A-Z0-9\-]+)$/i)
            const code = match ? match[1] : decodedText.trim()

            // Navigate to public status page or try admin lookup
            if (decodedText.includes("/status/")) {
              router.push(decodedText.startsWith("http") ? new URL(decodedText).pathname : decodedText)
            } else {
              router.push(`/status/${code}`)
            }
            onClose()
          },
          () => {}
        )
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err)
        if (!stopped) setError(`Camera error: ${msg}`)
      }
    }

    startScanner()

    return () => {
      stopped = true
      scannerRef.current?.stop().catch(() => {})
    }
  }, [router, onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80">
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 w-80">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-zinc-200">Scan ticket QR</h2>
          <button onClick={onClose} className="text-zinc-500 hover:text-zinc-300 text-lg leading-none">×</button>
        </div>

        {error ? (
          <div className="bg-red-950/40 border border-red-800 rounded-lg px-3 py-2 text-sm text-red-400">{error}</div>
        ) : scanned ? (
          <p className="text-sm text-emerald-400 text-center py-4">Scanned! Navigating…</p>
        ) : (
          <>
            <div
              id="qr-reader"
              ref={containerRef}
              className="rounded-lg overflow-hidden"
              style={{ width: "100%" }}
            />
            <p className="text-xs text-zinc-500 text-center mt-2">Point camera at the QR code on the label</p>
          </>
        )}
      </div>
    </div>
  )
}

function ScanIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" />
      <rect x="7" y="7" width="10" height="10" rx="1" />
    </svg>
  )
}
