import { prisma } from "@/lib/prisma"
import { notFound } from "next/navigation"
import Link from "next/link"
import { updateChecklistTemplateAction, deleteChecklistTemplateAction } from "../actions"
import { ChecklistTemplateForm } from "../checklist-template-form"
import { DeleteChecklistButton } from "./delete-button"
import { requireUser } from "@/lib/auth"

export default async function ChecklistTemplateDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser()
  const { id } = await params

  const template = await prisma.checklistTemplate.findUnique({
    where: { id },
    include: { items: { orderBy: { sortOrder: "asc" } } },
  })
  if (!template) notFound()

  const update = updateChecklistTemplateAction.bind(null, id)
  const del = deleteChecklistTemplateAction.bind(null, id)

  return (
    <div className="space-y-6 max-w-xl">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/checklists" className="text-zinc-500 hover:text-zinc-300 text-sm">← Checklists</Link>
          <span className="text-zinc-700">/</span>
          <h1 className="text-xl font-bold text-white">{template.name}</h1>
        </div>
        <DeleteChecklistButton name={template.name} onDelete={del} />
      </div>

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6">
        <ChecklistTemplateForm
          action={update}
          defaultValues={{
            name: template.name,
            deviceTypeHint: template.deviceTypeHint,
            active: template.active,
            itemLabels: template.items.map((i) => i.label),
          }}
        />
      </div>
    </div>
  )
}
