// Values shared by the e2e database seed and the specs. Test-only: they exist
// in a throwaway database under e2e/.tmp and nowhere else.
import path from "node:path"

export const PORT = 3100
export const BASE_URL = `http://localhost:${PORT}`
export const DB_PATH = path.resolve("e2e/.tmp/e2e.db")
export const OWNER_PASSWORD = "e2e-owner-password-not-real"
export const SHOP = { name: "E2E Repair Co", phone: "212-555-0100", taxRate: "8.25", warrantyDays: "30" }
export const PARTS = {
  battery: { id: "e2e-battery", name: "E2E laptop battery", price: 89, stock: 3 },
  labor: { id: "e2e-labor", name: "E2E battery labor", price: 60 },
  hourly: { id: "e2e-bench-hour", name: "E2E bench labor", price: 65 },
}

// Stand-in Square payment-links API (e2e/fake-square.mjs).
export const SQUARE_PORT = 3102
export const SQUARE_URL = `http://localhost:${SQUARE_PORT}`

// Stand-in Google sign-in server (e2e/fake-google.mjs). Not real credentials.
export const GOOGLE_PORT = 3101
export const GOOGLE_URL = `http://localhost:${GOOGLE_PORT}`
export const GOOGLE_CLIENT_ID = "e2e-client.apps.googleusercontent.com"
export const GOOGLE_CLIENT_SECRET = "e2e-google-secret-not-real"
