// Shared between the edge proxy and tests.
export const PUBLIC_PATHS = [
  "/login",
  "/setup",
  "/status",
  "/book",
  "/api/webhooks",
  "/api/cron",
  "/api/version",
  // Google sign-in start/callback: they create the session, so they can't need one.
  "/api/auth/google",
  // Workbench authenticates with its own ticket-scoped token (src/lib/workbench.ts).
  "/api/workbench",
]

export function isPublic(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"))
}
