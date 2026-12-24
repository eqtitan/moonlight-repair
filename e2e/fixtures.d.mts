// Types for fixtures.mjs (plain ESM so the seed script can import it with node).
export declare const PORT: number
export declare const BASE_URL: string
export declare const DB_PATH: string
export declare const OWNER_PASSWORD: string
export declare const SHOP: { name: string; phone: string; taxRate: string; warrantyDays: string }
export declare const PARTS: {
  battery: { id: string; name: string; price: number; stock: number }
  labor: { id: string; name: string; price: number }
  hourly: { id: string; name: string; price: number }
}
export declare const GOOGLE_PORT: number
export declare const GOOGLE_URL: string
export declare const GOOGLE_CLIENT_ID: string
export declare const GOOGLE_CLIENT_SECRET: string
export declare const SQUARE_PORT: number
export declare const SQUARE_URL: string
