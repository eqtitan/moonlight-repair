"use client"

import { useTransition, useState } from "react"

type TemplateData = {
  name?: string
  deviceTypeHint?: string | null
  active?: boolean
  itemLabels?: string[]
}

export function ChecklistTemplateForm({
  action,
  defaultValues,
}: {
  action: (fd: FormData) => Promise<{ error?: string } | void>
  defaultValues?: TemplateData
}) {
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [pending, startTransition] = useTransition()

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      const result = await action(fd)
      if (result?.error) {
        setError(result.error)
      } else {
        setSaved(true)
        setTimeout(() => setSaved(false), 2000)
      }
    })
  }

  const inputCls =
    "w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white placeholder-zinc-500 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-zinc-400 mb-1">Name *</label>
        <input
          name="name"
          required
          defaultValue={defaultValues?.name}
          placeholder="Phone screen repair, Laptop won't boot…"
          className={inputCls}
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-zinc-400 mb-1">Device type hint</label>
        <input
          name="deviceTypeHint"
          defaultValue={defaultValues?.deviceTypeHint ?? ""}
          placeholder="Phone, Laptop, Desktop… (optional, for your reference)"
          className={inputCls}
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-zinc-400 mb-1">Checklist items *</label>
        <textarea
          name="items"
          required
          rows={8}
          defaultValue={(defaultValues?.itemLabels ?? []).join("\n")}
          placeholder={"One item per line, e.g.:\nCheck charging port\nCheck camera\nCheck speaker\nCheck buttons"}
          className={`${inputCls} font-mono resize-none`}
        />
        <p className="text-xs text-zinc-600 mt-1">One item per line. Editing this later won&apos;t change checklists already attached to tickets.</p>
      </div>

      {defaultValues && (
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" name="active" defaultChecked={defaultValues.active ?? true} className="w-4 h-4 rounded accent-violet-500" />
          <span className="text-sm text-zinc-400">Active (shown as an option at ticket intake)</span>
        </label>
      )}

      {error && (
        <p className="text-sm text-red-400 bg-red-950/40 border border-red-800 rounded-lg px-3 py-2">{error}</p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="w-full py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors"
      >
        {pending ? "Saving…" : saved ? "Saved!" : "Save checklist"}
      </button>
    </form>
  )
}
