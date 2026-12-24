"use client"

type Option = { value: string; label: string }

/**
 * Segmented pill control — a modern replacement for a native <select> when the
 * choices are a small fixed set. Pass `name` to also emit a hidden input so it
 * works inside an uncontrolled <form> (FormData) submission.
 */
export function Segmented({
  value,
  onChange,
  options,
  name,
}: {
  value: string
  onChange: (value: string) => void
  options: Option[]
  name?: string
}) {
  return (
    <div className="flex gap-2 flex-wrap">
      {name && <input type="hidden" name={name} value={value} />}
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${
            value === o.value
              ? "border-violet-500 bg-violet-950/40 text-violet-300"
              : "border-zinc-700 text-zinc-400 hover:border-zinc-600"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
