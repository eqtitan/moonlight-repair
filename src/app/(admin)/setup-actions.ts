"use server"

import { revalidatePath } from "next/cache"
import { requireUser } from "@/lib/auth"
import { setSetting } from "@/lib/settings"
import { SETUP_HIDDEN_KEY } from "@/lib/setup-checklist"

/** Owner only: hide or show the "Getting set up" card. */
export async function setSetupChecklistHiddenAction(hidden: boolean) {
  const user = await requireUser()
  if (user.role !== "ADMIN") return { error: "Only the owner can change this" }
  await setSetting(SETUP_HIDDEN_KEY, hidden ? "true" : "false")
  revalidatePath("/")
  return { success: true }
}
