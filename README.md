# Moonlight

Self-hosted computer repair shop management — tickets, customers, devices,
quotes/invoicing, and walk-in POS, all in one app you run yourself.

## Why Moonlight?

The name is about moonlighting: repair work done on the side, outside a
main job. The app was called Bench while it was being built.
Moonlight's source is available to read and to run for your own business; it
is not open source (see [License](#license)).

Most repair-shop software is a monthly SaaS subscription with your customer
data sitting on someone else's server. If you're already running a home lab
or a small Docker/Unraid box, there's no reason to pay rent for ticket
tracking. Moonlight is a single Docker container, backed by SQLite, that you
own and back up yourself.

## What It Does

- Ticket intake and tracking, from diagnosis through repair to pickup
- Customer and device records, with encrypted device passwords
- Quotes and invoicing, including partial-payment tracking
- Walk-in retail POS sales, independent of the repair-ticket flow
- A public status page and booking form for customers — no login required
- Multi-technician logins with ADMIN / MANAGER / TECH roles

## Features

- **Ticket lifecycle** — intake, diagnosis, quote, repair, ready, picked up — with a printable digital repair-authorization form
- **Diagnostic checklists** — reusable templates attached at intake and printed on the authorization form
- **Device management** — device history per customer, passwords stored encrypted (AES-256-GCM)
- **Quotes & invoicing** — partial-payment tracking, print or save as PDF
- **Point of sale** — walk-in retail sales that don't need a repair ticket
- **Receipts** — printable and digital (email/SMS) receipts for both tickets and retail sales
- **Public customer portal** — token-based status page (`/status/[token]`) and a public booking form (`/book`)
- **Automated review requests** — Google review prompt sent on ticket close
- **Appointments & inventory** — scheduling and parts inventory tracking
- **Reporting** — cash/payments-by-method report, analytics dashboard
- **Multi-technician auth** — ADMIN/MANAGER/TECH roles, full audit log of admin actions
- **Hardening** — rate limiting on public endpoints, encrypted device passwords, error log, customer-communication log
- **Backups** — a backup endpoint you schedule nightly, keeping 30 days of snapshots

## Screenshots

Demo data throughout; the shop, customers and prices are made up.

![Dashboard with ticket counts, revenue, the shop board, active tickets, low stock and team workload](docs/screenshots/dashboard.png)

| Repair ticket | Inventory |
| --- | --- |
| ![Repair ticket showing its progress from intake to closed, the diagnosis, logged time, warranty and signed authorization](docs/screenshots/ticket.png) | ![Catalog of parts and services with stock levels, prices and a low stock alert](docs/screenshots/inventory.png) |
| **Walk-in checkout** | **Customer status page** |
| ![Retail sale with three items in the cart, payment method, tax and total](docs/screenshots/checkout.png) | ![Public repair status page with an itemized quote and buttons to approve or decline it](docs/screenshots/customer-status.png) |

To retake them after a UI change, run `npm run build && node e2e/readme-screenshots.mjs`.
It uses a temporary database, never an existing one.

## Project Status

Moonlight is at **v0.15.0**. It's built for and used by a small computer-repair shop.
It's pre-1.0: the schema and APIs can still change between minor versions
(see [Roadmap](#roadmap-to-100) below). Track changes in [CHANGELOG.md](CHANGELOG.md).

## Quick Start (Docker)

You need Git, Docker and `openssl` on the machine that will run Moonlight. The
commands below are for a Linux shell. If Docker needs `sudo` on your machine,
add it to the `docker` commands.

### 1 · Get the code

```bash
git clone https://github.com/eqtitan/moonlight-repair.git
cd moonlight-repair
```

### 2 · Create `.env`

Run this once, in the `moonlight-repair` folder. Your shell generates the two secrets and
writes the real values into the file:

```bash
( set -C; umask 077; cat > .env <<EOF
DATABASE_URL=file:/data/bench.db
JWT_SECRET=$(openssl rand -hex 32)
NEXTAUTH_URL=http://<your-server-ip-or-domain>:7070
CRON_SECRET=$(openssl rand -hex 16)
EOF
)
```

Then open `.env` and put your server's address in `NEXTAUTH_URL`. Don't add
quotes or `$(...)` to the file by hand: Docker passes both through literally.
The command refuses to overwrite an existing `.env`.

**Keep a copy of `JWT_SECRET` somewhere safe.** It signs sessions and is also
the key for stored device passwords. Changing or losing it signs everyone out
and makes those passwords permanently unreadable. Moonlight refuses to start
if it is shorter than 32 characters.

### 3 · Build and run

```bash
docker build -t moonlight:local .

docker run -d \
  --name moonlight \
  -p 7070:3000 \
  -v moonlight-data:/data \
  --env-file .env \
  --restart unless-stopped \
  moonlight:local
```

### 4 · First run

Visit `http://<your-server-ip-or-domain>:7070`. You'll land on a setup page.
Enter your business name, an admin password, your sales tax rate and your time
zone, and you're in.

New installs start with generic repair terms as a draft. Have a local attorney
review them before you use them with customers.

> **Finish setup before anyone else can reach the app.** Until setup is
> complete, `/setup` is open to everyone, and whoever submits it first becomes
> the owner. Don't forward a port or connect a tunnel or reverse proxy to a new
> install until you have created the owner password.

For a full Unraid-specific walkthrough (versioned image tags, Community
Apps template, nightly backups, upgrade steps), see
[README_UNRAID.md](README_UNRAID.md).

## Configuration

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | SQLite path, e.g. `file:/data/bench.db` |
| `JWT_SECRET` | Yes | Signs sessions and encrypts stored device passwords. At least 32 characters; generate with `openssl rand -hex 32`, then never change it |
| `NEXTAUTH_URL` | Yes | Where staff open the app, e.g. `http://your-server-ip:7070`. An `https://` value makes the login cookie HTTPS-only |
| `PUBLIC_URL` | No | Base for links customers get (status texts and emails, device QR labels) and the Square webhook address, e.g. `https://status.yourshop.com`. Defaults to `NEXTAUTH_URL` |
| `TRUSTED_PROXY_HEADER` | No | Client-IP header set by your proxy, e.g. `cf-connecting-ip` for Cloudflare Tunnel. See [Rate limits behind a proxy](#rate-limits-behind-a-proxy) |
| `CRON_SECRET` | No | Required to use the scheduled endpoints (`/api/cron/backup` and `/api/cron/reminders`); without it they are off |
| `TZ` | No | The server's time zone, e.g. `Europe/London`. The image's default is `UTC`. See [Time zone](#time-zone) |

Integration credentials (email, SMS, payment processor, etc.) are configured
in the admin Settings UI, not as environment variables — no restart needed
when you change them.

### Time zone

The time zone decides where one day ends and the next begins (reports, the
dashboard, reminder due dates) and the times that are printed. Moonlight uses
the first of these that is set:

1. the **Time zone** chosen at setup or later in Settings
2. the `TZ` variable (with `docker run`, `-e TZ=Area/City`)
3. `UTC`

Leaving the Settings choice blank means "use the server's time zone".

### Nightly backups

Moonlight doesn't schedule backups itself. Call the backup endpoint from cron on
the server; this line in `crontab -e` runs it at 3:45am:

```
45 3 * * * curl -fsS -H "x-cron-secret: YOUR_CRON_SECRET" http://localhost:7070/api/cron/backup
```

Snapshots are written to `backups/` next to the database (inside the data
volume). Copy them somewhere off the server, together with a copy of `.env`.

### Rate limits behind a proxy

Login, booking, quote approval and the Workbench connection are rate-limited
per IP address. By default that address is the first entry in
`X-Forwarded-For`, which **the caller can set to anything**, so per-IP limits
alone won't stop someone who changes it on every request. Login also locks per
account, and booking has a shop-wide cap; neither depends on the IP.

If Moonlight is behind a proxy, set `TRUSTED_PROXY_HEADER` to a header the
proxy **overwrites** with the real client address on every request:

| Proxy | Setting |
|---|---|
| Cloudflare Tunnel | `TRUSTED_PROXY_HEADER=cf-connecting-ip` |
| nginx with `proxy_set_header X-Real-IP $remote_addr;` | `TRUSTED_PROXY_HEADER=x-real-ip` |

- Don't use `x-forwarded-for` if the proxy appends to it, as nginx's
  `$proxy_add_x_forwarded_for` does: the first entry is still the caller's.
- The header is only trustworthy if every request comes through the proxy.
  Anyone who can reach Moonlight's port directly can send it themselves.
- Without a proxy, leave it unset.

## Development

You need Node.js 22. From the repo folder:

```bash
npm ci
export DATABASE_URL=file:./dev.db
export JWT_SECRET=$(openssl rand -hex 32)
export NEXTAUTH_URL=http://localhost:3000
npx prisma generate     # create the database client
node migrate.js         # apply database migrations
npm run dev             # start the dev server on port 3000
```

Tests (in a shell with the same three variables set):

```bash
npm test                             # unit tests (Vitest)
npx playwright install chromium      # first time only
npm run build && npm run test:e2e    # browser tests (Playwright)
npm run test:e2e:fresh               # first-run setup on an empty database
```

The end-to-end tests (`e2e/`) start the production build on port 3100
against a fresh, migrated, seeded database in `e2e/.tmp/`, then drive a real
Chromium through a whole repair as the tech and as the customer, plus
access-control checks. On a fresh Linux machine,
`npx playwright install --with-deps chromium` also installs the system
libraries the browser needs. CI runs the tests on every pull request.

## Tech Stack

Next.js 16 (Turbopack) · React 19 · Prisma 7 + better-sqlite3 · Tailwind CSS ·
bcryptjs + jose (JWT sessions) · Vitest

## Architecture

- **Auth** — `src/proxy.ts` is the Next.js edge gate; it validates the
  `bench_session` JWT cookie on every request and allows a small public
  allowlist (`/login`, `/setup`, `/status`, `/book`, webhooks, cron and a few
  others, listed in `src/lib/public-paths.ts`).
  `src/lib/auth.ts` handles session signing/verification.
- **Roles** — ADMIN (password-only), MANAGER and TECH (email + password,
  bcrypt-hashed). Admins/managers see Settings and the audit log; techs get
  a filtered "my tickets" view.
- **Data** — Prisma over SQLite, migrated with a custom runner (`migrate.js`)
  rather than the Prisma CLI, so migrations can run predictably inside the
  Docker entrypoint.
- **Audit & error logging** — every mutation writes to `AuditLog`;
  uncaught errors are captured via `src/instrumentation.ts` into `ErrorLog`,
  viewable on `/audit`.
- **Backups** — a cron-triggered endpoint takes a snapshot with SQLite's
  `VACUUM INTO` (not a raw file copy), so it is safe while the app is writing.

## Roadmap to 1.0.0

### Shipped
- `0.1.0` — Initial app: tickets, customers, devices, quotes/invoicing,
  multi-technician auth, hardening (rate limiting, encrypted device
  passwords, audit/error/communication logs)
- `0.2.0` — POS retail sales, diagnostic checklists, automated Google review
  requests, migration-chain fixes for fresh installs
- `0.3.0` — Printable retail receipts, reusable deploy script
- `0.4.0` — Digital (email/SMS) receipts for retail sales
- `0.5.0` — Security release: role checks on every action and revocable
  sessions, patched dependencies (Next.js 16.4.3) on Node 22 running as
  non-root, signed-only Square webhooks, unguessable status links,
  security headers, safe CSV export and email escaping, and CI
- `0.5.1` — `PUBLIC_URL` for customer-facing links (groundwork for public
  HTTPS through Cloudflare Tunnel); deploys keep optional settings
- `0.5.2` — Quotes and invoices: no double-charged labor, customers see
  the itemized quote before approving, quote texts give the total
- `0.5.3` — Renamed from Bench to Moonlight
- `0.5.4` — Tech view: drop-off notes on the ticket, device reuse for
  returning customers, one-off lines, stock taken when the repair starts
- `0.5.5` — Customer view: live progress on the status page, fuller
  receipts (serial, work done, warranty), emails greet customers by name
- `0.5.6` — Hourly services bill fractional hours (1.5 h no longer billed as 1 h)
- `0.6.0` — Deposits on tickets (applied to the invoice, refunds tracked) and "How did you hear about us?" with a per-source report
- `0.7.0` — Service reminders ("Remind in…" on tickets, a Reminders page, daily sending behind an on/off switch) and a common-problems pick-list at intake and on the booking form
- `0.8.0` — Shop board: sticky notes and to-dos on the dashboard and tickets (overdue highlighted), and benches/shelves with a location filter on the tickets list
- `0.8.1` — Runs on a local time zone instead of UTC: evening reports, dashboard revenue, printed times and booking dates no longer jump to tomorrow
- `0.8.2` — Square card payments are recorded on the invoice and cash report (once, tips kept out, overpayments flagged), and voiding an invoice gives its deposits back to refund
- `0.8.3` — "Send test email" and "Send test text" on Settings → Integrations show the real reason a send fails; the tab says where customer links point
- `0.8.4` — A voided invoice can be reissued (the original is kept), and invoices marked paid before payments were itemized now show in the cash report
- `0.9.0` — Stock count (count on a phone or the PC, scan a SKU, a manager applies the differences) and a stock history on every part
- `0.10.0` — Workbench connection (off by default): a ticket hands Workbench a one-time code, and the work report comes back onto the ticket. Workbench is a separate repair tool that isn't publicly available yet
- `0.11.0` — "Getting set up" checklist on the owner's dashboard, and a one-time import script for old PC Repair Tracker data (customers, computers, past repairs)
- `0.12.0` — "Sign in with Google" for the owner and staff (off by default; needs Moonlight on an https:// address)
- `0.12.1` — Security patch: Next.js 16.4.6, a patched `effect`, a 32-character minimum for `JWT_SECRET`, and an images-only uploads route
- `0.13.0` — Money and message fixes: customer texts sent in Twilio's format, walk-in sales in every money report, Square links that follow the amount owed, an email to the shop for each online booking, and Next.js 16.5.3
- `0.14.0` — Connect Gmail: send Moonlight's email from the shop's Google account without storing a password, and Windows clones that keep Linux line endings
- `0.15.0` — First public release: setup asks for tax rate and time zone, a time zone setting, generic draft terms for new installs, and the PolyForm Internal Use license

### Planned — `1.0.0`: Stable schema & API
The gate for 1.0.0 is **schema and API stability** — no more breaking
Prisma migrations or route-contract changes between releases. Until then,
treat every `0.x` minor as potentially breaking.

## Versioning

Moonlight follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and
[SemVer](https://semver.org/). `package.json`'s `version` is the single
source of truth for the release; `CHANGELOG.md`, the Docker image tag, and
`/api/version` are all kept in sync with it at release time. `0.x` is
pre-1.0 — breaking changes are allowed between minor versions.

## Security

To report a vulnerability, see [SECURITY.md](SECURITY.md). Please don't open a
public issue for it.

## Contributing

Bug reports and proposed changes are welcome. Please open an issue to discuss a
significant change before you start on it. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Moonlight is licensed under the
[PolyForm Internal Use License 1.0.0](LICENSE). In short:

- You may run it and change it for your own business, free of charge.
- You may not distribute copies of it, sell it, or offer it to others.

This is a summary; the [LICENSE](LICENSE) file is what counts. Moonlight is
source-available, **not** open source. For any other use you need permission:
open an issue to ask. To contribute a change back, see
[CONTRIBUTING.md](CONTRIBUTING.md).
