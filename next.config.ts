import type { NextConfig } from "next"

// Applied to every response. Deliberately no script-src: Analytics loads the
// Google Maps JS API, and Next inlines bootstrap scripts. The directives here
// are the ones that block real attacks on this app without breaking it:
//  - frame-ancestors / X-Frame-Options: nobody can embed the public status
//    page and trick a customer into clicking "Approve" (clickjacking)
//  - form-action / base-uri / object-src: no posting forms or resolving
//    links to other origins, no plugins
// HSTS belongs on the HTTPS front end (e.g. Cloudflare), not here: the app
// itself is served over plain HTTP on the LAN.
const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; form-action 'self'; base-uri 'self'; object-src 'none'",
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Status links carry the ticket code; never send the full URL to other sites.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Camera stays available to our own pages for the QR scanner.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" },
]

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["better-sqlite3", "@prisma/adapter-better-sqlite3"],
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Files posted by integrations (Workbench work reports) are untrusted HTML: show them
      // sandboxed (no scripts, forms or same-origin access) so they can never act as the
      // signed-in user. Listed after the general rule so this policy is the one sent.
      {
        source: "/api/tickets/:id/files/:fileId",
        headers: [{ key: "Content-Security-Policy", value: "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'none'" }],
      },
    ]
  },
}

export default nextConfig
