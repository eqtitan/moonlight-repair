import { defineConfig, devices } from "@playwright/test"
import { PORT, BASE_URL, DB_PATH, GOOGLE_URL, SQUARE_URL } from "./e2e/fixtures.mjs"

// The specs compute "today" too (e.g. due dates), so they use the same zone as
// the server and the browser. Node picks up a TZ change at runtime.
process.env.TZ = "America/New_York"

// End-to-end tests drive the production build in a real browser against a
// fresh, migrated, seeded SQLite database (e2e/prepare-db.mjs). They share
// one database, so they run in order on a single worker.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  // No retries: the tests share one database, so a retry runs on data the
  // failed attempt already changed and fails (or passes) for the wrong reason.
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  timeout: 60_000,
  use: {
    baseURL: BASE_URL,
    actionTimeout: 10_000,
    trace: "retain-on-failure",
    // A fixed shop zone, whatever machine runs the tests.
    timezoneId: "America/New_York",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "e2e",
      testMatch: /.*\.spec\.ts/,
      // Needs its own empty database and server: playwright.fresh.config.ts.
      testIgnore: /fresh-install\.spec\.ts/,
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"], storageState: "e2e/.tmp/owner.json" },
    },
  ],
  webServer: [
  {
    // Stand-in for Google's sign-in endpoints (Google sign-in tests).
    command: "node e2e/fake-google.mjs",
    url: `${GOOGLE_URL}/health`,
    reuseExistingServer: false,
    timeout: 30_000,
  },
  {
    // Stand-in for Square's payment links API.
    command: "node e2e/fake-square.mjs",
    url: `${SQUARE_URL}/health`,
    reuseExistingServer: false,
    timeout: 30_000,
  },
  {
    // Requires `npm run build` first (CI builds in an earlier step).
    command: `node e2e/prepare-db.mjs && npx next start -p ${PORT}`,
    url: `${BASE_URL}/api/version`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      DATABASE_URL: `file:${DB_PATH}`,
      JWT_SECRET: "e2e-only-not-a-secret",
      NEXTAUTH_URL: BASE_URL,
      CRON_SECRET: "e2e-only",
      UPLOADS_DIR: "e2e/.tmp/uploads",
      TZ: "America/New_York",
      SQUARE_API_URL: SQUARE_URL,
      // Point Google sign-in at the stand-in server. Environment-only on purpose:
      // Settings can never change where sign-ins go.
      GOOGLE_OIDC_AUTH_URL: `${GOOGLE_URL}/auth`,
      GOOGLE_OIDC_TOKEN_URL: `${GOOGLE_URL}/token`,
      GOOGLE_OIDC_JWKS_URL: `${GOOGLE_URL}/jwks`,
      GOOGLE_OIDC_ISSUER: GOOGLE_URL,
      GOOGLE_REVOKE_URL: `${GOOGLE_URL}/revoke`,
      GMAIL_SEND_URL: `${GOOGLE_URL}/gmail/send`,
    },
  },
  ],
})
