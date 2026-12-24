import { prisma } from "@/lib/prisma"
import { notFound } from "next/navigation"
import { TicketDetailClient } from "./ticket-detail-client"
import { DepositsCard } from "./deposits-card"
import { RemindersCard } from "./reminders-card"
import { BenchPicker } from "./bench-picker"
import { WorkbenchCard } from "./workbench-card"
import { startWorkbenchSessionAction } from "../workbench-actions"
import { workbenchEnabled } from "@/lib/workbench"
import { StickyNotes } from "@/components/sticky-notes"
import { addStickyNoteAction, setStickyNoteDoneAction, setTicketBenchAction } from "../../board-actions"
import { addServiceReminderAction, cancelServiceReminderAction } from "../../reminders/actions"
import { channelsReady } from "@/lib/reminder-send"
import { deviceLabel, localToday, unreachableReason } from "@/lib/service-reminders"
import { addDepositAction, refundDepositAction, applyDepositsAction } from "../deposit-actions"
import {
  advanceTicketStatusAction,
  addTicketNoteAction,
  updateTicketFieldAction,
  assignTechnicianAction,
  updateEstimatedCompletionAction,
  startTimerAction,
  stopTimerAction,
  setLaborMinutesAction,
  updateWarrantyDaysAction,
  markAuthSignedAction,
} from "../actions"
import { addPartToTicketAction, addCustomLineToTicketAction, removePartFromTicketAction } from "@/app/(admin)/inventory/actions"
import { attachChecklistToTicketAction, toggleTicketChecklistItemAction, updateTicketChecklistItemNoteAction } from "@/app/(admin)/checklists/actions"
import { decryptNullable } from "@/lib/crypto"
import { requireUser } from "@/lib/auth"
import { getBusinessInfo, getSetting } from "@/lib/settings"

export default async function TicketDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser()
  const { id } = await params

  const [ticket, allParts, technicians, checklistTemplates, reminderTemplates, ready, business, benches] = await Promise.all([
    prisma.ticket.findUnique({
      where: { id },
      include: {
        customer: true,
        device: true,
        notes: { orderBy: { createdAt: "asc" } },
        parts: { include: { part: true } },
        photos: { orderBy: { createdAt: "asc" } },
        checklistItems: { orderBy: { sortOrder: "asc" } },
        invoice: true,
        assignedTo: true,
        deposits: { orderBy: { createdAt: "asc" } },
        serviceReminders: { orderBy: { dueDate: "asc" } },
        stickyNotes: {
          where: { doneAt: null },
          include: { assignedTo: { select: { name: true } }, ticket: { select: { id: true, ticketCode: true } }, customer: { select: { id: true, name: true } } },
        },
      },
    }),
    prisma.part.findMany({
      where: { active: true },
      orderBy: [{ kind: "asc" }, { name: "asc" }],
      select: { id: true, name: true, sellPrice: true, quantityOnHand: true, kind: true, rateType: true },
    }),
    prisma.technician.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.checklistTemplate.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, deviceTypeHint: true },
    }),
    prisma.reminderTemplate.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, message: true, defaultMonths: true },
    }),
    channelsReady(),
    getBusinessInfo(),
    prisma.bench.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, color: true, active: true } }),
  ])

  if (!ticket) notFound()
  const taxRate = parseFloat((await getSetting("tax_rate_default")) ?? "0") || 0
  const [wbEnabled, wbFiles] = await Promise.all([
    workbenchEnabled(),
    prisma.ticketFile.findMany({
      where: { ticketId: id, source: "workbench" },
      orderBy: { createdAt: "desc" },
      select: { id: true, label: true, createdAt: true, size: true },
    }),
  ])

  // Decrypt the device unlock code for display (stored encrypted at rest).
  if (ticket.device?.customerPassword) {
    ticket.device.customerPassword = decryptNullable(ticket.device.customerPassword)
  }

  return (
    <TicketDetailClient
      ticket={ticket}
      allParts={allParts}
      technicians={technicians}
      checklistTemplates={checklistTemplates}
      taxRate={taxRate}
      advanceStatus={advanceTicketStatusAction.bind(null, id)}
      addNote={addTicketNoteAction.bind(null, id)}
      updateField={updateTicketFieldAction.bind(null, id)}
      addPart={addPartToTicketAction.bind(null, id)}
      addCustomLine={addCustomLineToTicketAction.bind(null, id)}
      removePart={removePartFromTicketAction}
      assignTechnician={assignTechnicianAction.bind(null, id)}
      updateEta={updateEstimatedCompletionAction.bind(null, id)}
      startTimer={startTimerAction.bind(null, id)}
      stopTimer={stopTimerAction.bind(null, id)}
      setLaborMinutes={setLaborMinutesAction.bind(null, id)}
      updateWarrantyDays={updateWarrantyDaysAction.bind(null, id)}
      markAuthSigned={markAuthSignedAction.bind(null, id)}
      attachChecklist={attachChecklistToTicketAction.bind(null, id)}
      toggleChecklistItem={toggleTicketChecklistItemAction}
      updateChecklistItemNote={updateTicketChecklistItemNoteAction}
      depositsSlot={
        <DepositsCard
          deposits={ticket.deposits}
          hasInvoice={!!ticket.invoice && ticket.invoice.status !== "VOID"}
          invoicePaid={ticket.invoice?.status === "PAID"}
          invoiceVoid={ticket.invoice?.status === "VOID"}
          isClosed={ticket.status === "CLOSED" || ticket.status === "CANCELLED"}
          addDeposit={addDepositAction.bind(null, id)}
          refundDeposit={refundDepositAction}
          applyDeposits={applyDepositsAction.bind(null, id)}
        />
      }
      benchSlot={
        <BenchPicker benches={benches} currentId={ticket.benchId} setBench={setTicketBenchAction.bind(null, id)} />
      }
      notesSlot={
        <StickyNotes
          title="Notes & to-dos"
          notes={ticket.stickyNotes}
          technicians={technicians}
          serverToday={localToday()}
          showLinks={false}
          askTicketCode={false}
          emptyText="No open to-dos for this ticket"
          add={addStickyNoteAction.bind(null, id)}
          setDone={setStickyNoteDoneAction}
        />
      }
      remindersSlot={
        <RemindersCard
          reminders={ticket.serviceReminders}
          templates={reminderTemplates}
          vars={{
            first: ticket.customer.firstName || ticket.customer.name.split(" ")[0] || "there",
            device: deviceLabel(ticket.device),
            business: business.name,
            phone: business.phone,
          }}
          reachNote={unreachableReason(ticket.customer, ready)}
          isClosed={ticket.status === "CLOSED" || ticket.status === "CANCELLED"}
          today={localToday()}
          addReminder={addServiceReminderAction.bind(null, id)}
          cancelReminder={cancelServiceReminderAction}
        />
      }
      workbenchSlot={
        <WorkbenchCard
          ticketId={id}
          enabled={wbEnabled}
          isClosed={ticket.status === "CLOSED" || ticket.status === "CANCELLED"}
          files={wbFiles}
          start={startWorkbenchSessionAction.bind(null, id)}
        />
      }
    />
  )
}
