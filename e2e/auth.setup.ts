import { test as setup, expect } from "@playwright/test"
import { OWNER_PASSWORD } from "./fixtures.mjs"

// Sign in once and reuse the session: login is rate-limited (8 tries / 15 min).
setup("owner signs in", async ({ page }) => {
  await page.goto("/login")
  await page.locator('input[name="password"]').fill(OWNER_PASSWORD)
  await page.getByRole("button", { name: /sign in/i }).click()
  await expect(page).toHaveURL(/\/$/)
  await page.context().storageState({ path: "e2e/.tmp/owner.json" })
})
