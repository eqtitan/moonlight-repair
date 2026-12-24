import { getSettings } from "@/lib/settings"
import { BookingFormClient } from "./booking-form-client"
import { submitBookingAction } from "./actions"
import { referralSourceOptions } from "@/lib/referral-source-db"
import { parseCommonProblems } from "@/lib/common-problems"

export const dynamic = "force-dynamic"

export default async function BookPage() {
  const settings = await getSettings(["business_name", "working_hours_start", "working_hours_end", "device_types", "common_problems"])
  const referralSources = (await referralSourceOptions()).map((r) => r.name)
  const businessName = settings.business_name ?? "Moonlight"
  const startH = parseInt(settings.working_hours_start ?? "9") || 9
  const endH = parseInt(settings.working_hours_end ?? "17") || 17
  const deviceTypes = (settings.device_types ?? "").split("\n").map((s) => s.trim()).filter(Boolean)
  const fallbackTypes = deviceTypes.length > 0 ? deviceTypes : ["Desktop", "Laptop", "Phone", "Tablet", "Other"]
  const timeSlots: string[] = []
  for (let h = startH; h <= endH; h++) {
    timeSlots.push(`${h.toString().padStart(2, "0")}:00`)
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col items-center py-12 px-4">
      <div className="w-full max-w-lg space-y-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-white">{businessName}</h1>
          <p className="text-zinc-400 mt-1">Book a Repair Appointment</p>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6">
          <BookingFormClient timeSlots={timeSlots} deviceTypes={fallbackTypes} referralSources={referralSources} commonProblems={parseCommonProblems(settings.common_problems).filter((p) => p.public).map((p) => p.name)} action={submitBookingAction} />
        </div>
      </div>
    </div>
  )
}
