"use client"

import { useEffect, useState, useTransition } from "react"
import { setupAction } from "./actions"
import { isValidTimeZone, timeZoneOptions } from "@/lib/time-zone"

export default function SetupPage() {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [zones, setZones] = useState<string[]>([])
  const [timeZone, setTimeZone] = useState("")

  // In an effect because the page is prerendered: only the browser knows its zone.
  useEffect(() => {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone
    setZones(timeZoneOptions(detected))
    setTimeZone(isValidTimeZone(detected) ? detected : "UTC")
  }, [])

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      const result = await setupAction(fd)
      if (result?.error) setError(result.error)
    })
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-950">
      <div className="w-full max-w-sm space-y-6 p-8 bg-zinc-900 border border-zinc-800 rounded-xl">
        <div className="text-center">
          <div className="text-3xl mb-2">🌙</div>
          <h1 className="text-xl font-bold text-white">Welcome to Moonlight</h1>
          <p className="text-sm text-zinc-500 mt-1">Let&apos;s set up your shop</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="businessName" className="block text-sm font-medium text-zinc-400 mb-1">
              Business name
            </label>
            <input
              id="businessName"
              name="businessName"
              type="text"
              required
              autoFocus
              placeholder="e.g. Moonlight Computer Repair"
              className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-zinc-400 mb-1">
              Admin password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              required
              minLength={8}
              placeholder="At least 8 characters"
              className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent"
            />
          </div>

          <div>
            <label htmlFor="confirm" className="block text-sm font-medium text-zinc-400 mb-1">
              Confirm password
            </label>
            <input
              id="confirm"
              name="confirm"
              type="password"
              required
              className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent"
            />
          </div>

          <div>
            <label htmlFor="taxRate" className="block text-sm font-medium text-zinc-400 mb-1">
              Sales tax rate (%)
            </label>
            <input
              id="taxRate"
              name="taxRate"
              type="number"
              min={0}
              max={100}
              step={0.001}
              required
              className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent"
            />
            <p className="text-xs text-zinc-600 mt-1">Enter 0 if you don&apos;t charge sales tax.</p>
          </div>

          <div>
            <label htmlFor="timeZone" className="block text-sm font-medium text-zinc-400 mb-1">
              Time zone
            </label>
            <select
              id="timeZone"
              name="timeZone"
              required
              value={timeZone}
              onChange={(e) => setTimeZone(e.target.value)}
              className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent"
            >
              {zones.map((zone) => (
                <option key={zone} value={zone}>{zone}</option>
              ))}
            </select>
          </div>

          {error && (
            <p className="text-sm text-red-400 bg-red-950/40 border border-red-800 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={pending}
            className="w-full py-2 px-4 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white font-medium rounded-lg transition-colors"
          >
            {pending ? "Setting up…" : "Create account"}
          </button>
        </form>
      </div>
    </div>
  )
}
