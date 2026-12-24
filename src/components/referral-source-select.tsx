export function ReferralSourceSelect({
  name,
  options,
  defaultValue,
  className,
}: {
  name: string
  options: { id: string; name: string }[]
  defaultValue?: string | null
  className?: string
}) {
  if (options.length === 0) return null
  return (
    <div className={className}>
      <label htmlFor={name} className="block text-sm font-medium text-zinc-400 mb-1">How did they hear about us?</label>
      <select id={name} name={name} defaultValue={defaultValue ?? ""}
        className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-500">
        <option value="">— Not asked —</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </div>
  )
}
