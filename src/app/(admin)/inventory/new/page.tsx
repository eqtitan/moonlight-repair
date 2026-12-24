import Link from "next/link"
import { createPartAction } from "../actions"
import { PartForm } from "../part-form"

export default function NewPartPage() {
  return (
    <div className="space-y-6 max-w-xl">
      <div className="flex items-center gap-3">
        <Link href="/inventory" className="text-zinc-500 hover:text-zinc-300 text-sm">← Catalog</Link>
        <span className="text-zinc-700">/</span>
        <h1 className="text-xl font-bold text-white">Add Item</h1>
      </div>

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6">
        <PartForm action={createPartAction} />
      </div>
    </div>
  )
}
