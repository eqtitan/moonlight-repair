import { requireUser } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { AppointmentsClient } from "./appointments-client"
import {
  confirmAppointmentAction,
  cancelAppointmentAction,
  completeAppointmentAction,
} from "./actions"

export default async function AppointmentsPage() {
  await requireUser()
  const appointments = await prisma.appointment.findMany({
    where: { status: { notIn: ["CANCELLED", "COMPLETED"] } },
    orderBy: [{ appointmentDate: "asc" }, { appointmentTime: "asc" }],
    include: { customer: true },
  })

  const past = await prisma.appointment.findMany({
    where: { status: { in: ["CANCELLED", "COMPLETED"] } },
    orderBy: { createdAt: "desc" },
    take: 20,
    include: { customer: true },
  })

  return (
    <AppointmentsClient
      appointments={appointments}
      past={past}
      onConfirm={confirmAppointmentAction}
      onCancel={cancelAppointmentAction}
      onComplete={completeAppointmentAction}
    />
  )
}
