import { prisma } from "@/lib/prisma"
import { requireUser } from "@/lib/auth"
import { hasRole } from "@/lib/roles"
import { channelsReady, remindersEnabled } from "@/lib/reminder-send"
import { localToday, reminderStatus, unreachableReason } from "@/lib/service-reminders"
import { RemindersClient, type ListRow } from "./reminders-client"
import {
  cancelServiceReminderAction, saveReminderTemplateAction, sendServiceReminderNowAction, setRemindersEnabledAction,
} from "./actions"

export const dynamic = "force-dynamic"

export default async function RemindersPage() {
  const user = await requireUser()
  const today = localToday()

  const include = {
    customer: { select: { id: true, name: true, phone: true, email: true, smsOptIn: true } },
    ticket: { select: { id: true, ticketCode: true } },
  } as const
  const [open, done, templates, enabled, ready] = await Promise.all([
    prisma.serviceReminder.findMany({ where: { sentAt: null, cancelledAt: null }, orderBy: { dueDate: "asc" }, include }),
    prisma.serviceReminder.findMany({
      where: { OR: [{ sentAt: { not: null } }, { cancelledAt: { not: null } }] },
      orderBy: { createdAt: "desc" }, take: 50, include,
    }),
    prisma.reminderTemplate.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    remindersEnabled(),
    channelsReady(),
  ])

  const toRow = (r: (typeof open)[number]): ListRow => ({
    id: r.id,
    dueDate: r.dueDate,
    message: r.message,
    status: reminderStatus(r, today),
    sentAt: r.sentAt,
    sentVia: r.sentVia,
    lastError: r.lastError,
    customerId: r.customer.id,
    customerName: r.customer.name,
    ticketId: r.ticket?.id ?? null,
    ticketCode: r.ticket?.ticketCode ?? null,
    reachNote: unreachableReason(r.customer, ready),
  })

  return (
    <RemindersClient
      open={open.map(toRow)}
      done={done.map(toRow)}
      templates={templates.map((t) => ({ id: t.id, name: t.name, message: t.message, defaultMonths: t.defaultMonths, active: t.active }))}
      enabled={enabled}
      ready={ready}
      canManage={hasRole(user.role, "MANAGER")}
      setEnabled={setRemindersEnabledAction}
      cancel={cancelServiceReminderAction}
      sendNow={sendServiceReminderNowAction}
      saveTemplate={saveReminderTemplateAction}
    />
  )
}
