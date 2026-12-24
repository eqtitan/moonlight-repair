# Changelog

All notable changes to Moonlight are documented in this file. The app was
called Bench while it was being built; the `bench_session` cookie and the
`bench.db` file keep that name.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Moonlight is in the **pre-1.0** phase — APIs, schemas, and configuration may
change between minor versions.

## [Unreleased]

## [0.15.0] — 2026-12-24

First public release.

### Added
- The setup page asks for the sales tax rate and the time zone, along with the business name and password.
- **Time zone** setting. Blank means the server's time zone. Moonlight uses the saved setting first, then `TZ`, then UTC.

### Changed
- New installs get generic repair terms, as a draft for a local attorney to review.
- Tax rates can have up to three decimal places.
- **The image's default time zone is UTC**, not `America/New_York`. If you upgrade with `docker run` or Compose and have no zone saved, pick one in Settings or pass `-e TZ=Area/City` (see README_UNRAID.md).
- **The license is PolyForm Internal Use 1.0.0.** See `LICENSE`.

### Fixed
- Two people submitting the setup page at once can no longer both become the owner.
- The PC Repair Tracker import reads dates in the shop's saved time zone, and its customer note gives the years actually found in the data.
- A failed "Connect again" for Gmail no longer cancels the connection that was working.

## [0.14.0] — 2026-12-24

### Added
- **Connect Gmail** (Settings → Integrations → Email with Gmail, owner only): Moonlight sends its email through the shop's Google account without storing a Gmail password. It asks Google for permission to send mail and to see which address it is, nothing else; it can't read mail. The permission is stored encrypted, never sent to the browser, and Disconnect also cancels it at Google. Works on a shop-network address: after approving, you paste the address of a page that doesn't load. The setup guide on the card lists the Google Cloud steps. SMTP keeps working and is used when Gmail isn't connected.

### Fixed
- A clone made on Windows now keeps Linux line endings (`.gitattributes`). Git for Windows could convert `docker-entrypoint.sh`, and the image built by `deploy.ps1` then failed its preflight with "no such file or directory".

### Tests
- The stand-in Google also plays the Gmail API (`GMAIL_SEND_URL`, `GOOGLE_REVOKE_URL`, environment only): connect, refused permission, an address from an earlier try, send and disconnect.

## [0.13.0] — 2026-12-24

### Security
- **Next.js 16.5.3.** 16.4.6 is affected by the advisories published on 2026-12-15 (fixed in 16.5.2), including denial of service through image optimization and streaming `HEAD` requests, and cross-site scripting through link prefetching.
- **Patched `cross-spawn`, `mysql2`, `semver` and `vite`.** New advisories against these made CI's dependency audit fail. Prisma's CLI pins `mysql2` 3.24.4, so `package.json` overrides it to 3.27.0; Moonlight uses SQLite and never connects to MySQL.
- **Before upgrading from 0.12.0 or earlier, check your `JWT_SECRET` length** (command in README_UNRAID.md). Since 0.12.1 the container refuses to start if it is under 32 characters.

### Changed
- **`docker-compose.yml` needs `NEXTAUTH_URL` in `.env`.** It used to hold a fixed address; now Compose stops with a message until you set your own. `deploy.ps1` is unaffected: it copies the value from the running container.
- Install docs and in-app sample text (label preview, test-text placeholder, "Getting set up" import hint) use generic examples.

### Fixed
- **Texts to customers are sent to the number in the form Twilio requires** (+15551234567), however it was typed. Before, only "Send test text" converted it, so the test could pass while a text to "(555) 123-4567" was refused. An incomplete number is refused with a reason.
- Intake recognizes a returning customer's phone number whatever its format, including the "(555) 123-4567" form the PC Repair Tracker import stores.
- **Walk-in sales now count in the money reports**: the daily cash report, the dashboard's revenue, analytics and the paid CSV export. They were left out, so the drawer held more than the report said. A voided sale isn't counted anywhere, including on the day it was made. The CSV's "Ticket" column is now "Ticket or sale".
- **A Square payment link can be remade when the amount owed changes**, after a part payment or a reissued invoice. The invoice says when its link asks for the wrong amount and offers a new one; the old link is turned off at Square first. Before, Square refused the second request, and the old link kept asking for the old amount. A payment that was already going through on the old link is still recorded. Square's own reason is shown when a link can't be made.
- The text that confirms an appointment is now in the message log like every other text, sent or failed.
- The progress bar on the customer status page no longer runs its last two labels together as "ReadyDone", and all seven steps now fit on a phone, where the last ones used to be cut off. Phones show the label of the current step only.
- The README's `.env` example put `$(openssl rand -hex 32)` inside the file. Docker doesn't run commands in an env file, so the secret became that literal, publicly known text. The new steps write real random values.

### Added
- **The shop gets an email when someone books online**, sent to the business email in Settings with who, what and when. Before, a booking only showed as a count on the dashboard. It needs email (SMTP) set up; a mail problem never blocks the booking.
- `SECURITY.md`, a Dependabot config, and README sections on finishing `/setup` before exposing a new install and on rate limits behind a proxy.

### Database
- Migration `20261224000000_square_links`: new `SquareLink` table, with one row copied in for each existing Square link. No existing column or row changes, so the previous version still runs on the migrated database.

### Tests
- e2e runs a stand-in Square (`e2e/fake-square.mjs`) through the `SQUARE_API_URL` environment variable.
- The container's start check for `JWT_SECRET` is now covered: missing, 31 and 32 characters, and that no migration runs when it refuses.

### Docs
- README now has real screenshots (dashboard, repair ticket, inventory, walk-in checkout, customer status page), taken with invented demo data. `e2e/readme-screenshots.mjs` retakes them.

## [0.12.1] — 2026-11-27

### Security
- **Next.js 16.4.6.** Clears the published advisories affecting 16.0.0 to 16.4.4 (cache disclosure and response-injection issues on self-hosted apps).
- **A short `JWT_SECRET` is refused at start.** The container exits with a clear message if the secret is under 32 characters. The secret signs sessions and derives the device-password key, and the install guide already generates 64. Keep your existing value if it is 32 or more characters; changing it signs everyone out and makes stored device passwords unreadable.
- **A patched `effect`.** The Prisma CLI config package pins `effect` 3.20.0, which has a published high-severity ReDoS advisory and failed CI's dependency audit. `package.json` now overrides it to 3.22.5. It is a build-time dependency, not part of the running app.
- **The uploads route serves images only.** It now answers 404 for any file that is not a jpg, png, webp or gif, and rejects path separators inside a segment.

## [0.12.0] — 2026-11-13

### Added
- feat(auth): **Sign in with Google** (off by default). OpenID Connect authorization code flow with PKCE, a one-time state and nonce (kept in a signed 10-minute cookie), and the ID token verified against Google's keys (issuer, audience, expiry, nonce, verified email). Only the owner email set in Settings and active staff accounts (with a password set) get in; nothing is ever created from a Google sign-in. Sessions, roles, sign-out and the audit log ("auth.login … (Google)") work as before. Unknown accounts are refused and audited.
- Settings → Integrations → **Google sign-in (staff)** (owner only): on/off, Client ID, Client secret (stored like the other secrets, never sent to the browser), owner's Google email, and "Staff passwords: Allowed / Off: staff must use Google". The owner password always keeps working.
- Needs Moonlight at an https:// address on a real domain (Google refuses plain IP addresses); the settings card shows the redirect URI to register and warns until then.

### Tests
- e2e runs a stand-in Google (`e2e/fake-google.mjs`, same OIDC flow, PKCE checked) via `GOOGLE_OIDC_*` environment variables, which only the environment can set.

## [0.11.0] — 2026-11-12

### Fixed
- deploy.ps1 now copies `scripts/` to the build host. Without the folder the image build failed.

### Added
- feat(dashboard): **Getting set up** card for the owner: staff logins, email tested, texts tested, stock counted, old customers imported, public address, card payments. "3 of 7 done", each item linking to where it's fixed; worked out from data Moonlight already has (no table). Hide/Show. Suggests switching reminders on once email or texts work.
- feat(import): `scripts/import-pcrt.mjs`, a one-time import of a PC Repair Tracker dump: customers (merged by phone/email), one device per computer, and closed tickets with the original dates and notes. Dry run by default, `--apply` once, `--undo` removes every imported row (and refuses if real work has been added to an imported customer). Money, device passwords, card digits and signatures are deliberately not imported; imported tickets get random codes and nobody is opted in to texts. See `docs/pcrt-import.md`.

### Changed
- The Docker image now includes `scripts/` (run by hand with `docker exec`; nothing runs at startup).

## [0.10.0] — 2026-11-08

### Added
- feat(workbench): **Workbench connection** for a separate repair tool, **off by default** (owner switch on Settings → Integrations). On a ticket, "Start Workbench session" shows a 6-digit code that works once, for 10 minutes; Workbench trades it for a token that only reaches that ticket and lasts at most 24 hours. Workbench reads the ticket summary (code, title, issue, customer name, device, technician; nothing financial or contact details) and posts its work report back: the HTML report is attached to the ticket (Workbench card) and an internal note lists what was done; with SMTP set up and a customer email, the customer can be emailed the summary. Posting the report ends the session (the token stops working). Only SHA-256 hashes of codes and tokens are stored; turning the switch off ends every open session at once. Endpoints under `/api/workbench/`, rate-limited per IP.

### Security
- Reports posted by integrations are served sandboxed (`Content-Security-Policy: sandbox`, no scripts or same-origin access) and only to signed-in staff, so an HTML report can't act as the logged-in user.

### Database
- Migration `20261113000000_workbench_api`: new tables `TicketFile` and `WorkbenchPairing`. No existing column or row changes, so the previous version still runs on the migrated database.

## [0.9.0] — 2026-11-08

### Added
- feat(inventory): **Stock count** (Inventory → Stock count). Count on a phone or the PC: type each number, search by name, or scan/type a SKU and press Enter to jump to that part. Each number saves as you leave its box, so a count can be paused or split between people. A review shows only the differences with their cost value; a manager or the owner finishes (applies them all at once) or cancels (no change). Parts not counted are left as they are. Finished counts are kept under "Past counts".
- Finishing applies each part's difference (counted − what Moonlight had when it was counted) to its stock as it is then, so a sale or repair that used the part after it was counted isn't undone. Stock never goes below 0.
- **Stock history** on each part: every count change and manual change, with before → after, who and when. The +/- on a part now takes a reason (it used to be discarded), and changing the number on the part form is recorded too.

### Database
- Migration `20261112000000_stock_count`: new tables `StockCount`, `StockCountLine` and `StockAdjustment`. No existing column or row changes.

## [0.8.4] — 2026-11-08

### Added
- feat(invoices): **Reissue invoice** for a voided invoice (managers and the owner), from the invoice and the ticket. It rebuilds the same invoice from the ticket's current parts, starting from the voided version's labor, tax rate, hand-typed lines and notes. Cash and card payments that stayed on it through the void count toward the new total (any excess is flagged to refund); deposits returned at the void are applied again. The voided version is kept and shown on the invoice ("Revised once" → view original). Before, a ticket whose invoice was voided could never be billed again.

### Fixed
- fix(payments): invoices marked paid by early versions (before payments were itemized) had an amount paid but no payment rows, so the daily cash report and payment history left them out. A one-time backfill records the difference as one payment on the day the invoice was paid, with its own method and the note "Recorded before payments were itemized".

### Database
- Migration `20261111000000_invoice_reissue`: new `InvoiceRevision` table, plus the one-time backfill above (an `INSERT` into `Payment` with a fixed id per invoice, so it can't run twice). No existing column or row changes.

## [0.8.3] — 2026-11-07

### Added
- feat(settings): **Send test email** and **Send test text** on Settings → Integrations (owner only). They send one message with the saved SMTP or Twilio settings and show the provider's real answer, with a hint for the usual causes (Gmail App Password, wrong host/port, Twilio credentials, From number, trial-account verified numbers). One try per 10 seconds; each try is in the audit log (recipient and outcome, never credentials).
- The Integrations tab says where customer links in texts and emails point, and warns while that address only works on the shop network.

### Changed
- Email and SMS sends now give up after about 15 seconds instead of nodemailer's two-minute default, and failures are logged with their reason. Saved secrets are stripped from any provider message before it is shown or logged.

## [0.8.2] — 2026-11-07

### Fixed
- fix(square): Square card payments are now recorded. The webhook listened for `payment.completed` and `order.updated` and read `data.object.order.id`; Square sends `payment.created` / `payment.updated` with the payment at `data.object.payment`, and `order.updated` carries only a summary, so no Square payment could ever have been matched. It now:
  - records a completed payment (`status` COMPLETED) as a SQUARE Payment of `amount_money` against the invoice whose payment link it came from, so the invoice's amount paid, receipt and daily cash report include it, and marks the invoice PARTIAL or PAID
  - records each Square payment once, even when Square retries or sends both the created and updated events (Square's payment id is stored and unique)
  - keeps tips out of the invoice amount (noted on the payment)
  - flags a payment of more than was owed (for example the link paid after the invoice was settled in cash) in the error log, to refund the extra in Square; the money is still recorded, because it was received
  - ignores payments that didn't come from a Moonlight link, and logs (does not record) money that arrives for an invoice that was voided after its link was sent
- fix(invoices): voiding an invoice gives its deposits back. Deposit money applied to the invoice is returned to the deposits, so the ticket shows it as open with "Refund due" and a manager records the refund there. Cash and card payments stay on the voided invoice. The cash report still counts the deposit on the day it was taken.

### Database
- Migration `20261110000000_square_payment_id` is additive only: a nullable `Payment.squarePaymentId` column with a unique index. No existing rows change.

## [0.8.1] — 2026-11-06

### Fixed
- fix(time): the app now runs on a local time zone. The image sets `TZ=America/New_York`; before, the container ran on UTC, so in the evening in US time zones "today" was already tomorrow. That affected:
  - the daily cash report's default day (and its previous/next links), which also picked the UTC date but used local bounds, so an evening deposit fell outside "today"
  - "Today's revenue" on the dashboard
  - printed times on reports and receipts, which were shown in UTC
  - the dates in the invoice CSV export and in-app backup file names
  - which day the reminder run treats as "today" and "tomorrow"
- fix(status): a ticket's estimated completion date is formatted as the date it was saved as, so moving off UTC doesn't show it a day early on the customer status page.
- fix(booking): the earliest bookable date is tomorrow in the visitor's own time zone; in the evening it had skipped a day.
- test: e2e runs in a fixed time zone, America/New_York (server, browser and specs), whatever machine runs it.

## [0.8.0] — 2026-11-06

### Added
- feat(board): shop-board sticky notes. The dashboard has a "Shop board" of open to-dos: call-backs, parts to order, pickups and anything else, each with an optional due date, a person it is for, and a link to a ticket (typed by its code; the ticket's customer is linked too). Overdue notes are red and counted, notes due today are amber, and the board sorts them first. A ticket shows its own notes, and notes added there are linked to it. Ticking a note off removes it from the board (with Undo); done notes are kept. "Today" is the browser's date, so evening notes aren't shown as overdue while the server is on UTC.
- feat(tickets): benches and shelves. Each ticket has a Location ("Bench 1", "Bench 2", "Waiting for parts", "Ready shelf" and others), shown as a coloured badge on the tickets list, which can now be filtered by location (or "Not set"). The list is edited on Settings → Forms, with a colour per bench; removing one retires it, and tickets already there keep it.

### Database
- Migration `20261109000000_shop_board` is additive only: it adds the `StickyNote` and `Bench` tables (with 5 starter benches) and a nullable `Ticket.benchId` column. No existing rows change.

## [0.7.0] — 2026-11-06

### Added
- feat(reminders): service reminders. "Remind in…" on a ticket schedules a message for a later date (3, 6 or 12 months, or any date), started from a template such as Tune-up, Yearly cleaning or Backup check, with the customer's first name, device, shop name and phone filled in. A new Reminders page lists scheduled, due, sent and cancelled reminders. Managers can send one now, turn automatic sending on or off, and edit the templates. The daily `/api/cron/reminders` run sends due reminders by text (only if the customer opted in) and email, logs each one to the customer's communication history, and never sends the same reminder twice. A reminder that can't reach the customer waits instead of counting as a failure; one more than two weeks overdue is shown as missed and isn't sent automatically.
- feat(intake): common problems. A pick-list on Settings → Forms ("Won't turn on", "Cracked screen", "Virus or pop-ups" and others) shows as chips at intake that fill in the issue title and reported issue. Each one can also be offered on the public booking form.

### Changed
- reminders: automatic sending, appointment reminders included, is now controlled by the `reminders_enabled` setting and is off until a manager turns it on from the Reminders page.

### Database
- Migration `20261108000000_service_reminders` is additive only: it adds the `ServiceReminder` and `ReminderTemplate` tables (with 3 starter templates) and two settings rows (`reminders_enabled` = false and a starter `common_problems` list), inserted only if missing. No existing rows change.

## [0.6.0] — 2026-11-06

### Added
- feat(deposits): take a deposit on a ticket before its invoice exists (cash, check or other), with a printable deposit receipt. When the invoice is created, open deposits are applied to it as payments, oldest first. If the deposits are more than the invoice, the ticket shows "Refund due", and a manager records the refund there. The invoice builder shows the deposits and the balance due. Card details are never stored; card money stays in Square.
- feat(customers): "How did they hear about us?" A list of sources (Google search, Facebook, Friend or family, Repeat customer, Saw the sign, Other) is managed on Settings → Forms. New customers pick one at intake or on the customer form, and the booking form asks too (its answer goes into the appointment notes). Removing a source hides it but keeps existing customers' answers. Reports shows customers and paid revenue per source.

### Changed
- reports: the daily cash report counts a deposit on the day it was taken and a refund on the day it was given back. The payment created when a deposit is applied isn't counted again.
- fix(square): a Square payment link now charges the balance still owed rather than the whole invoice total, so deposits and earlier partial payments aren't charged twice.

### Database
- Migration `20261107000000_deposits_referral_sources` is additive only: it adds the `Deposit` and `ReferralSource` tables (with 6 starter sources), plus nullable `Customer.referralSourceId` and `Payment.depositId` columns. No existing rows change, and 0.5.6 runs unchanged on the migrated database.

## [0.5.6] — 2026-11-06

### Fixed
- fix(billing): hourly services bill fractional hours. `TicketPart.quantity` was declared Float in the Prisma schema in 0.2.0, but the database column stayed INTEGER, and the SQLite adapter reads an INTEGER column as a whole number. So 1.5 h of hourly labor, including hours prefilled from the ticket timer, showed and invoiced as 1 h. The new migration `20261106000000_ticket_part_quantity_real` rebuilds the table with a REAL column, keeping every row, column and foreign key.

### Added
- test(schema): a unit test runs the real migration chain and checks every scalar field in `schema.prisma` has a database column of a matching type, so this kind of drift fails CI. There's also an e2e test that bills 1.5 h of hourly labor and checks $97.50 survives a reload. Both fail without the migration.

### Added
- docs(release): releases are tagged `vX.Y.Z`, with a GitHub release carrying the CHANGELOG notes. Tagging is now part of the release steps in AGENTS.md. README_UNRAID and AGENTS.md describe the real `deploy.ps1` release flow, which replaces the old manual `docker save`/`scp` steps, and how to roll back to a tagged version.
- ops(unraid): health alert. `moonlight-health.sh`, run by cron every 5 minutes on Unraid, sends an Unraid notification when Moonlight stops responding for two checks in a row, reminds you hourly, and sends an all-clear on recovery. It's documented in README_UNRAID.

### Added
- test(e2e): Playwright end-to-end tests, run in CI on every pull request. They drive the production build in a real browser against a fresh, migrated, seeded database. Covered: intake; the refused empty quote; quote totals; the customer seeing and approving the price; stock taken at repair start, not at quote time; the invoice without double labor; the cash payment; the receipt's serial, work performed and warranty; the unsigned-close prompt; the customer's progress updates and phone link; device reuse; one-off lines; services kept out of Low Stock; and signed-out, forged-cookie and unsigned-webhook access. 14 tests, about 11 seconds. Reintroducing the old stock-at-quote bug makes them fail.

## [0.5.5] — 2026-11-01

### Changed
- feat(status): the customer status page moves along with the repair. Automatic progress notes are now customer-visible ("We've started diagnosing your device." through "Picked up. Thanks for choosing us!") and show their time; before, customers only ever saw "Ticket created". Cancellation notes stay staff-only. The stepper reads Received, Diagnosing, Quote, Approved, Repairing, Ready, Done. It used to show "Repair" twice and run "Ready" into "Complete". The footer gives the shop phone as a tap-to-call link.
- feat(receipts): repair receipts show the device serial number, the work performed, and the warranty, with its end date once the ticket is closed, or "starting the day you pick up" before that.
- feat(emails): customer emails (status updates, review requests, retail receipts) greet the customer by first name, escaped, instead of "Hi,".
- feat(tickets): closing a ticket whose repair authorization was never marked signed asks for confirmation first.
- feat(intake): the device PIN is masked while typed at the counter, with a show/hide toggle. It stays a text field so browsers don't offer to save it as a password.

## [0.5.4] — 2026-11-01

### Added
- feat(tickets): an **At drop-off** card on the ticket shows what the customer said and the device's condition at intake. These were saved but only appeared on the printed authorization. They now live on the ticket (new `Ticket.reportedIssue` and `Ticket.conditionNotes`, backfilled from each ticket's device), so each visit keeps its own notes.
- feat(intake): returning customers can pick a device they've brought in before ("Brought this in before?"). The new ticket reuses that device instead of creating a duplicate, and the saved PIN is kept unless a new one is entered.
- feat(tickets): **+ One-off item** adds a line that isn't in the catalog (description, price, quantity, taxable). It's stored as a hidden single-use catalog row (kind `CUSTOM`), never shown in Inventory, the POS, search or Low Stock, and deleted with its line.

### Fixed
- fix(inventory): parts come out of stock when the repair starts (In Repair), not when they're added to a quote. A declined quote no longer leaves inventory wrong, and a part that still has to be ordered can be quoted (out-of-stock parts are selectable on tickets; stock may go negative to show what to order). Each ticket line records whether its stock was taken (`TicketPart.stockCommitted`, defaulting to true so lines added under the old rules aren't counted twice), and removing a line returns stock only if it was taken.
- fix(dashboard): Low Stock lists only active physical parts. Services like "Diagnostic fee" no longer show as "0 left".
- fix(quotes): a quote built from the ticket's lines keeps following them after it's sent, so a part added mid-repair raises the bill and a removed part doesn't linger as phantom labor. Only an amount typed in by the tech is fixed. In 0.5.2, sending a quote saved the line total.
- fix(tickets): removing a line now trusts the stored line, not the browser, for what to restock.

## [0.5.3] — 2026-11-01

### Changed
- chore(brand): the app is now called **Moonlight**, after moonlighting (paid side work). "Bench" was a working name, and a commercial repair-shop product already uses it. The browser title, the login and first-run setup headings, and the shop name used on receipts, the status page and customer messages when no business name is set, all say Moonlight. So do the README, Unraid guide and deploy script. Unchanged on purpose: the `bench_session` cookie (renaming it would sign everyone out), and the `bench.db` file and `bench-*` backup names (host backup scripts depend on them).

## [0.5.2] — 2026-11-01

### Fixed
- fix(invoices): creating an invoice from a ticket no longer charges the quote twice. The Labor box used to start at the whole quote, on top of the ticket's parts & services lines, so a $149 quote itemized as $89 + $60 invoiced $325.57 instead of $162.78. Labor now starts at whatever the quote covers beyond the lines (usually $0).
- fix(status): the customer's status page now shows what they are approving: the diagnosis, each line, subtotal, tax, total and warranty, above the Approve / Decline buttons. Before, it asked for approval without showing a price.
- fix(tickets): the quote follows the parts & services lines. With no typed-in quote, the ticket shows the line total, plus subtotal, tax and total under the lines and a warning if a typed quote is below them. Sending the quote saves that price, and a quote with no lines and no amount can't be sent. Status changes the server refuses now show their reason instead of silently doing nothing.
- fix(messages): the "quote ready" text and email give the total with tax and a link to approve online, instead of "please call us to approve".

## [0.5.1] — 2026-11-01

### Added
- feat(config): new optional `PUBLIC_URL` for links that leave the shop: status texts and emails, device QR labels, and the address the Square webhook signature is checked against. It falls back to `NEXTAUTH_URL`, so nothing changes until it's set. This lets Moonlight be published through Cloudflare Tunnel without pointing `NEXTAUTH_URL` at an `https://` address, which would make the login cookie HTTPS-only and sign out staff on the plain-http LAN. The Square setup hint in Settings now shows the exact webhook URL.

### Fixed
- fix(deploy): `deploy.ps1` carries the optional `PUBLIC_URL` and `TRUSTED_PROXY_HEADER` settings over to the new container. Before, it kept only the four required settings and silently dropped the rest. If they don't arrive unchanged, the preflight aborts or the live swap rolls back. The summary lists which settings were carried.

## [0.5.0] — 2026-11-01

### Security
- fix(auth): every server action, private page and private API route now checks the signed-in user itself instead of relying only on the edge proxy. Role rules: technicians run the shop (tickets, customers, invoices, POS); managers also manage settings, technician accounts, checklist templates, parts, voids and the invoice CSV export; only the owner login can change payment/email/SMS/maps credentials, manage manager accounts, or change the owner password. Previously any technician could do all of this.
- fix(auth): sessions are re-checked against the database on every request. Deactivating a technician or resetting their password signs them out everywhere immediately (new `Technician.sessionVersion` + `admin_session_version` setting); previously a removed technician kept access for up to 30 days. A token with a missing role no longer defaults to ADMIN.
- fix(settings): secret values (Square token and webhook key, Twilio token, SMTP password, Maps key) are no longer sent to the browser; the form shows whether each is saved and a blank field keeps the stored value.
- fix(uploads): customer device photos (`/api/uploads`) now require a signed-in user.
- chore(deps): upgrade Next.js 16.2.9 → 16.4.3 (critical advisory), Prisma 7.8 → 7.10.1, nodemailer 9 → 10, plus `npm audit fix`; `npm audit` now reports 0 vulnerabilities (was 16 production: 1 critical, 10 high).
- chore(docker): Node 20 (end-of-life) → Node 22 LTS; the app now runs as the unprivileged `node` user instead of root (on each start the entrypoint hands anything in `/data` not owned by `node` over to it, which covers the upgrade from root-owned data and backups restored as root on the host, then drops privileges); compilers removed from the runtime image (703 MB → 417 MB); added a `.dockerignore` so `.env` and local databases can never be copied into an image; added a Docker `HEALTHCHECK`.
- fix(webhooks): the Square webhook now rejects every request (503) until a webhook signature key is configured, and compares signatures in constant time. Previously, with no key set, anyone could post a fake payment and mark a matching invoice PAID. Cron secrets are also compared in constant time.
- fix(auth): login attempts are also limited per account (10 failures / 15 min), so changing the claimed IP no longer bypasses the lockout. Public booking has a shop-wide cap, and the rate limiter is bounded in memory. New optional `TRUSTED_PROXY_HEADER` (e.g. `cf-connecting-ip`) makes per-IP limits exact behind a proxy.
- fix(status): new ticket codes are `TKT-XXXXX-XXXXX` from a CSPRNG (~50 bits, was 6 characters from `Math.random`); existing codes keep working. Status-page and quote-response lookups that miss are limited per IP (20/hour). There is deliberately no shop-wide cap, which anyone could trip to take every status link offline; the 50-bit codes are what make links unguessable.
- fix(headers): every response now sends `Content-Security-Policy: frame-ancestors 'none'; form-action 'self'; base-uri 'self'; object-src 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy` and `Permissions-Policy`, and no longer sends `X-Powered-By`. This blocks clickjacking of the public quote-approval button.
- fix(export): the invoice CSV export neutralizes cells that start with `=`, `+`, `-`, `@`, tab or CR, so a customer name like `=HYPERLINK(…)` can't run as a formula when the file is opened in Excel. Plain numbers are unchanged.
- fix(email): customer, device, part and business names are HTML-escaped in every email (status updates, receipts, review requests, appointment reminders, quote alerts), and only http(s) links are clickable. Appointment reminders previously inserted the name typed on the public booking form as raw HTML into an email sent from the shop's account.

### Fixed
- fix(deploy): the image makes `/app` world-readable (deploy.ps1 copies folders from Windows as 700, which the non-root app could not read). deploy.ps1 now preflights the new image against a copy of the database before touching the live container, polls health for 60s, really rolls back on failure, reports the true outcome, and has a `-PreflightOnly` rehearsal mode.
- fix(backup): the in-app backup's cleanup only deletes its own `bench-YYYY-MM-DD.db` / `uploads-YYYY-MM-DD.tar.gz` files and always keeps the newest 7 of each. It used to delete any `bench-*.db` older than 30 days, which would have wiped the host-side nightly snapshots and the pre-deploy snapshots in the same folder.
- fix(build): silenced Turbopack's "whole project traced" warning from `src/lib/backup.ts`, so the standalone build no longer pulls the whole source tree into the server bundle.
- docs: README_UNRAID backup section rewritten for the host-side nightly backup and weekly restore check, with restore steps.

### Added
- ci: GitHub Actions runs migrations on an empty database, type check, unit tests, build and `npm audit` on every PR and push to master.

## [0.4.0] — 2026-07-11

### Added
- feat(sales): digital receipts — on-demand "Email receipt" / "Text receipt" buttons on the retail-sale detail page, shown when the customer has the relevant contact info on file. Email sends the full receipt; SMS sends a short summary only (no link).

## [0.3.0] — 2026-07-10

### Added
- feat(sales): printable receipt for retail (walk-in POS) sales, mirroring the existing ticket-receipt pattern

### Fixed
- fix(db): fix a second instance of the migration-chain column-drop bug — `add_technicians`'s table rebuild also silently dropped `Ticket.estimatedCompletionDate`, `laborMinutes`, `timerStartedAt`, `warrantyDays`, and `warrantyExpiresAt` on a truly fresh bootstrap. `migrate.js` now tolerates "already satisfied" gap-fix migrations instead of hard-failing. Existing databases were unaffected; this only mattered for fresh installs.
- Also added `deploy.ps1`, a reusable deploy script, and fixed several other items from a deployment review.

## [0.2.0] — 2026-07-06

### Fixed
- fix(db): fix migration chain so a fresh database bootstraps cleanly — previously a brand-new deployment could not initialize its schema
- fix(build): fix TS2741 build failure — `LabelTemplate` was missing its required `scales` property, blocking `npm run build`

### Added
- feat(reviews): automated Google review requests sent on ticket close
- feat(checklists): reusable diagnostic checklist templates, attached at intake and printed on the repair authorization form
- feat(pos): walk-in retail point-of-sale sale flow, independent of repair tickets

## [0.1.0] — 2026-06-20

### Added
- Initial full application: ticket, customer, and device management
- Quotes and invoicing, including partial-payment tracking
- Multi-technician authentication
- Hardening: rate limiting, encrypted device passwords, audit log, error log, and communication log
