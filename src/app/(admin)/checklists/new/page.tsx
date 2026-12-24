import Link from "next/link"
import { createChecklistTemplateAction } from "../actions"
import { ChecklistTemplateForm } from "../checklist-template-form"

export default function NewChecklistTemplatePage() {
  return (
    <div className="space-y-6 max-w-xl">
      <div className="flex items-center gap-3">
        <Link href="/checklists" className="text-zinc-500 hover:text-zinc-300 text-sm">← Checklists</Link>
        <span className="text-zinc-700">/</span>
        <h1 className="text-xl font-bold text-white">New Checklist</h1>
      </div>

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6">
        <ChecklistTemplateForm action={createChecklistTemplateAction} />
      </div>
    </div>
  )
}
