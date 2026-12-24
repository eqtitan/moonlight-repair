# Security policy

## Supported versions

Only the latest release gets security fixes. Moonlight is pre-1.0, so fixes are
not backported to older `0.x` versions.

## Reporting a vulnerability

Please don't report a vulnerability in a public issue, pull request or
discussion.

Use **Security → Report a vulnerability** on this repository. That opens a
private report only the maintainer can see. If the button isn't there, open an
issue that says only that you'd like to report a security problem, with no
details, and the maintainer will arrange a private channel.

Please include:

- the version (`/api/version` shows it) and how Moonlight is hosted
- the steps to reproduce it, and what an attacker gains
- any logs or screenshots, with customer data and secrets removed

Moonlight is maintained by one person, so replies are best effort. Please allow
time for a fix before you publish details.

## Running Moonlight safely

- Finish `/setup` before the app is reachable from outside. Until then, the
  first person to open it can claim the owner account.
- Generate `JWT_SECRET` with `openssl rand -hex 32`, keep a private copy, and
  don't change it. It signs sessions and is the key for stored device passwords.
- Publish only the customer pages to the internet and keep the staff login on
  your own network. [README_UNRAID.md](README_UNRAID.md) lists the paths.
- Set `TRUSTED_PROXY_HEADER` only to a header your proxy overwrites. See
  [Rate limits behind a proxy](README.md#rate-limits-behind-a-proxy).
- Treat backups as sensitive. The database holds customer data and integration
  credentials, and a saved `.env` holds the key to device passwords.
