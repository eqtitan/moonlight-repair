import { defineConfig, devices } from "@playwright/test"

// First-run setup on an empty database. The spec starts (and restarts) its own
// server, so there is no webServer here. Requires `npm run build` first.
export default defineConfig({
  testDir: "e2e",
  testMatch: /fresh-install\.spec\.ts/,
  workers: 1,
  retries: 0,
  reporter: "list",
  timeout: 180_000,
  outputDir: "test-results/fresh",
  use: {
    ...devices["Desktop Chrome"],
    actionTimeout: 10_000,
    timezoneId: "Asia/Tokyo",
    locale: "en-US",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
})
