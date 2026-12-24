"use client"

import { useState, useTransition } from "react"
import { startGmailConnectAction, finishGmailConnectAction, disconnectGmailAction } from "./gmail-actions"

const btn = "px-3 py-2 bg-zinc-700 hover:bg-zinc-600 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"

/** Connect or disconnect Gmail. Inside the settings <form>, so nothing here submits it. */
export function GmailConnect({ address, connected, clientSaved }: { address: string; connected: boolean; clientSaved: boolean }) {
  const [url, setUrl] = useState<string | null>(null)
  const [pasted, setPasted] = useState("")
  const [pending, startTransition] = useTransition()
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)

  function run(work: () => Promise<void>) {
    setNote(null)
    startTransition(async () => {
      try { await work() } catch { setNote({ ok: false, text: "That didn't work. Reload the page and try again." }) }
    })
  }

  const start = () => run(async () => {
    const r = await startGmailConnectAction()
    if ("error" in r) setNote({ ok: false, text: r.error })
    else { setUrl(r.url); setPasted("") }
  })
  const finish = () => run(async () => {
    const r = await finishGmailConnectAction(pasted)
    if ("error" in r) return setNote({ ok: false, text: r.error })
    setUrl(null)
    setPasted("")
    setNote({ ok: true, text: `Connected. Email now goes out from ${r.address}.` })
  })
  const disconnect = () => run(async () => {
    const r = await disconnectGmailAction()
    if ("error" in r) return setNote({ ok: false, text: r.error })
    setNote({ ok: true, text: r.revoked ? "Disconnected." : "Disconnected here, but Google couldn't be told. Remove Moonlight at myaccount.google.com/connections too." })
  })

  return (
    <div className="border-t border-zinc-800 pt-3 space-y-3" data-testid="gmail-connect">
      {connected && !url && (
        <p className="text-sm text-emerald-300">Connected as <strong>{address}</strong>. All of Moonlight&rsquo;s email goes out from this account.</p>
      )}
      {url ? (
        <ol className="space-y-3 text-sm text-zinc-300 list-decimal pl-5">
          <li>
            <a href={url} target="_blank" rel="noopener noreferrer" className="text-violet-400 hover:text-violet-300 underline">Open Google&rsquo;s sign-in page</a>, choose the shop&rsquo;s account and allow sending. If Google warns that the app isn&rsquo;t verified, that&rsquo;s your own project: choose Advanced, then continue.
          </li>
          <li>You&rsquo;ll land on a page that <strong>won&rsquo;t load</strong>. That&rsquo;s expected. Copy its whole address from the address bar.</li>
          <li className="space-y-2">
            <label htmlFor="gmail-pasted" className="block">Paste the address here:</label>
            <div className="flex flex-wrap gap-2">
              <input
                id="gmail-pasted"
                // No name: not part of the saved settings.
                type="text"
                autoComplete="off"
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (!pending && pasted.trim()) finish() } }}
                placeholder="http://127.0.0.1:8976/?state=…"
                className="flex-1 min-w-48 px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-500 text-sm"
              />
              <button type="button" onClick={finish} disabled={pending || !pasted.trim()} className={btn}>{pending ? "Connecting…" : "Finish"}</button>
              <button type="button" onClick={() => { setUrl(null); setNote(null) }} disabled={pending} className="px-3 py-2 text-sm text-zinc-400 hover:text-zinc-200">Cancel</button>
            </div>
          </li>
        </ol>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={start} disabled={pending || !clientSaved} className={btn}>{connected ? "Connect again" : "Connect Gmail"}</button>
          {connected && <button type="button" onClick={disconnect} disabled={pending} className="px-3 py-2 text-sm text-red-300 hover:text-red-200 disabled:opacity-50">Disconnect</button>}
          {!clientSaved && <span className="text-xs text-zinc-500">Save the client ID and secret first.</span>}
        </div>
      )}
      {note && (
        <p role="status" className={`text-sm rounded-lg px-3 py-2 ${note.ok ? "bg-emerald-950/50 text-emerald-300 border border-emerald-900" : "bg-red-950/50 text-red-300 border border-red-900"}`}>{note.text}</p>
      )}
    </div>
  )
}
