export type ChecklistTemplateItemInput = { label: string; sortOrder: number }

/**
 * Build the ticket-checklist-item rows to create for a ticket, copied from a
 * template's items at intake time. Copying (rather than referencing the
 * template) keeps historical tickets stable even if the template is edited
 * or deleted later.
 */
export function buildTicketChecklistItems(
  templateItems: ChecklistTemplateItemInput[]
): { label: string; sortOrder: number; checked: false; note: null }[] {
  return templateItems
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((item) => ({ label: item.label, sortOrder: item.sortOrder, checked: false as const, note: null }))
}

/** Parse newline-delimited checklist item labels from a textarea into template-item shape. */
export function parseChecklistItemLines(text: string): ChecklistTemplateItemInput[] {
  return text
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((label, i) => ({ label, sortOrder: i }))
}
