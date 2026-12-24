"use client"

export function PrintButton() {
  return (
    <button
      onClick={() => window.print()}
      className="no-print"
      style={{ marginBottom: 24, padding: "8px 16px", background: "#111", color: "#fff", border: "none", borderRadius: 6, cursor: "pointer", fontSize: 13 }}
    >
      Print / Save PDF
    </button>
  )
}
