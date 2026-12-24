// A stranger's first install, against a freshly built Docker image with an
// empty data volume: finish setup, check what it saved, restart, sign in again.
// Usage: node .github/scripts/first-install.mjs <container> <url>
import { execFileSync } from "node:child_process"
import { chromium, expect } from "@playwright/test"

const [container, base] = process.argv.slice(2)
if (!container || !base) throw new Error("usage: first-install.mjs <container> <url>")

const PASSWORD = "first-install-not-a-secret"
const TAX = "8.375"
// A zone whose calendar date differs from UTC right now (one of these always
// does), so the dashboard's date shows which zone the server really uses.
const ZONE = new Date().getUTCHours() >= 10 ? "Pacific/Kiritimati" : "Pacific/Pago_Pago"
const today = () =>
  new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: ZONE })

async function waitUntilUp() {
  for (let i = 0; i < 60; i++) {
    if (await fetch(`${base}/api/version`).then((r) => r.ok, () => false)) return
    await new Promise((r) => setTimeout(r, 1000))
  }
  throw new Error("the container didn't answer within 60 seconds")
}

async function fillSetup(page, password) {
  await page.locator('[name="businessName"]').fill("First Install Repair")
  await page.locator('[name="taxRate"]').fill(TAX)
  await page.locator('[name="timeZone"]').selectOption(ZONE)
  await page.locator('[name="password"]').fill(password)
  await page.locator('[name="confirm"]').fill(password)
  const answered = page.waitForResponse((r) => r.request().method() === "POST")
  await page.locator('button[type="submit"]').click()
  await answered
}

await waitUntilUp()
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ baseURL: base })
  await page.goto("/")
  await expect(page).toHaveURL(/\/setup$/)
  await fillSetup(page, PASSWORD)
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible()
  await expect(page.getByText(today(), { exact: true })).toBeVisible()

  await page.goto("/settings")
  await page.getByRole("button", { name: "Integrations", exact: true }).click()
  await expect(page.locator('[name="tax_rate_default"]')).toHaveValue(TAX)
  await expect(page.locator('[name="time_zone"]')).toHaveValue(ZONE)

  execFileSync("docker", ["restart", container], { stdio: "inherit" })
  await waitUntilUp()
  const again = await (await browser.newContext({ baseURL: base })).newPage()
  // Setup is closed: a second try can't replace the owner's password.
  await again.goto("/setup")
  if (/\/setup$/.test(again.url())) {
    await fillSetup(again, "somebody-elses-password")
    await expect(again).not.toHaveURL(/\/setup$/)
  }
  await again.goto("/login")
  await again.locator('input[name="password"]').fill(PASSWORD)
  await again.getByRole("button", { name: /sign in/i }).click()
  await expect(again.getByRole("heading", { name: "Dashboard" })).toBeVisible()
  await expect(again.getByText(today(), { exact: true })).toBeVisible()
  console.log(`first install OK (tax ${TAX}%, ${ZONE}, still set after a restart)`)
} finally {
  await browser.close()
}
