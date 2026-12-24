# Moonlight — Unraid Deployment Guide

Replace `your-server-ip`, `your-nas-ip` and `<nas-backup-folder>` below with your
own values.

## 1. Build the image (on your Windows dev machine)

Moonlight images are tagged with the app's actual `package.json` version — **not**
a floating `latest` tag — so you can always tell what code is running in a
given container. The build also bakes in the git commit SHA and build
timestamp (read back at `/api/version`).

```powershell
cd C:\path\to\moonlight-repair

# Read the version straight out of package.json (PowerShell)
$VERSION = (Get-Content package.json | ConvertFrom-Json).version
$GIT_SHA = (git rev-parse --short HEAD)
$BUILD_TIME = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")

# Build the Docker image, tagged with the version
docker build `
  --build-arg GIT_SHA=$GIT_SHA `
  --build-arg BUILD_TIME=$BUILD_TIME `
  -t moonlight:$VERSION .

# Export it
docker save -o moonlight.tar moonlight:$VERSION

# Upload to Unraid and load it
scp moonlight.tar root@your-server-ip:/tmp/
ssh root@your-server-ip "docker load -i /tmp/moonlight.tar && rm /tmp/moonlight.tar"
```

Equivalent bash form of the same build command (e.g. if building from WSL or
directly on Unraid):

```bash
docker build \
  --build-arg GIT_SHA=$(git rev-parse --short HEAD) \
  --build-arg BUILD_TIME=$(date -u +%Y-%m-%dT%H:%M:%SZ) \
  -t moonlight:0.15.0 .
```

## 2. First-time setup on Unraid

SSH into Unraid and run:

```bash
# Create the data directory
mkdir -p /mnt/user/appdata/moonlight

# Generate a secure JWT secret
JWT_SECRET=$(openssl rand -hex 32)
CRON_SECRET=$(openssl rand -hex 16)

echo "JWT_SECRET=$JWT_SECRET"   # Save this!
echo "CRON_SECRET=$CRON_SECRET" # Save this!

# Start the container
docker run -d \
  --name moonlight \
  -p 7070:3000 \
  -v /mnt/user/appdata/moonlight:/data \
  -e DATABASE_URL="file:/data/bench.db" \
  -e JWT_SECRET="$JWT_SECRET" \
  -e NEXTAUTH_URL="http://your-server-ip:7070" \
  -e CRON_SECRET="$CRON_SECRET" \
  --restart unless-stopped \
  moonlight:0.15.0
```

Replace `0.15.0` with whatever version you just built and loaded — check
`docker images` on Unraid if unsure, or hit `/api/version` on a running
container to confirm what's currently deployed.

### Or with Docker Compose

`docker-compose.yml` reads its settings from a `.env` file next to it (git
ignores it). `NEXTAUTH_URL` has no default, so Compose stops with a message
until you set it. `TZ` is optional and defaults to `UTC`:

```bash
JWT_SECRET=<your generated secret>
CRON_SECRET=<your generated secret>
NEXTAUTH_URL=http://your-server-ip:7070
TZ=Europe/London
```

Then run `docker compose up -d`. `deploy.ps1` doesn't use this file; it copies
its settings from the running container.

## 3. First run

Visit **http://your-server-ip:7070** in your browser.

You'll be taken to the setup page. Enter your business name, an admin password,
your sales tax rate and your time zone. That's it. You're in.

New installs start with generic repair terms as a draft. Have a local attorney
review them before you use them with customers.

## 4. Nightly backups

Backups run on the Unraid host, not inside the app. Register every
cron line in `/boot/config/go`: a crontab line added by hand silently
disappears on a reboot. Only `moonlight-reminders.sh` is in this repo; the
other scripts are your own to write, and this is what they should do.

| What | Where |
|---|---|
| Nightly backup, 3:45am | `/boot/config/scripts/bench-db-backup.sh` |
| Weekly restore check, Sundays 4:05am | `/boot/config/scripts/bench-backup-verify.sh` |
| Health alert, every 5 min | `/boot/config/scripts/moonlight-health.sh` |
| Reminders run, 9:00am (sends only while "Automatic sending" is on) | `/boot/config/scripts/moonlight-reminders.sh` (copy of [`ops/moonlight-reminders.sh`](ops/moonlight-reminders.sh)) |
| Cron registration | `/boot/config/go` (re-added on every boot) |
| Logs | `/mnt/user/appdata/moonlight/backups/logs/` |

Each night `bench-db-backup.sh`:
1. takes a WAL-safe `sqlite3 .backup` of `bench.db` and runs `PRAGMA integrity_check`
2. saves the container's `JWT_SECRET` / `CRON_SECRET` / `NEXTAUTH_URL` to a
   `chmod 600` `.env` next to it — device unlock codes are encrypted with a key
   derived from `JWT_SECRET`, so a DB without it can't be fully restored
3. tars `uploads/` if it isn't empty
4. copies everything to the cache pool (e.g. `/mnt/cache/data/bench-backups`) and
   off-host to the NAS (`<nas-backup-folder>`, 30 days kept)
5. keeps at least the 7 newest locally, and raises an Unraid notification on
   any failure

Files are named `bench-nightly-<timestamp>.{db,env}`. The weekly check pulls
the newest NAS copy back and verifies age, integrity, schema and that its
`JWT_SECRET` still matches the running container.

**Health alert:** every 5 minutes `moonlight-health.sh` checks that the
container is running, Docker-healthy, and answering `/api/version`. After two
bad checks in a row (about 10 minutes, so a deploy's swap never trips it), it
sends an Unraid notification ("Moonlight is down", with the reason). While it
stays down it reminds you hourly, and it sends "Moonlight is back up" when it
recovers. Only state changes are logged, to `backups/logs/health.log`.

**Restoring a bad database (the server is fine):** stop the container, copy the
chosen `bench-nightly-*.db` over `bench.db` (delete any `bench.db-wal` /
`bench.db-shm`), and start it again. From 0.5.0 the container re-owns files
restored as root on startup.

### Full restore after losing the server

Use this if the server's appdata, or the server itself, is gone. Rehearse it
once before you need it, and check that you can sign in and that device PINs
still decrypt.

1. **Get the newest backup set off the NAS.** It's in `<nas-backup-folder>` on
   `your-nas-ip`. Take the newest
   `bench-nightly-<timestamp>.db` and the `.env` with the **same** timestamp.
   The `.env` holds `JWT_SECRET`. Without it, sign-ins reset and device PINs
   can't be decrypted, so never restore a `.db` without its own `.env`.
2. **Get an image.** If `moonlight:<version>` is still in `docker images`,
   use it. Otherwise build one from a clean clone of the repo: on Unraid, from
   the clone, run `docker build -t moonlight:<version> .`. Don't use
   `deploy.ps1` for this first start, because it copies its settings from the
   running container and there isn't one yet.
3. **Put the database in place and start the container with the backup's
   secrets:**

   ```bash
   mkdir -p /mnt/user/appdata/moonlight
   cp bench-nightly-<timestamp>.db /mnt/user/appdata/moonlight/bench.db
   set -a; . ./bench-nightly-<timestamp>.env; set +a   # JWT_SECRET, CRON_SECRET, NEXTAUTH_URL
   docker run -d --name moonlight -p 7070:3000 \
     -v /mnt/user/appdata/moonlight:/data \
     -e DATABASE_URL="file:/data/bench.db" -e JWT_SECRET="$JWT_SECRET" \
     -e NEXTAUTH_URL="$NEXTAUTH_URL" -e CRON_SECRET="$CRON_SECRET" \
     --restart unless-stopped moonlight:<version>
   ```

   Add `-e PUBLIC_URL=...` and `-e TRUSTED_PROXY_HEADER=...` too if Moonlight
   was published through Cloudflare Tunnel. Older `.env` files don't contain
   them. If you never chose a **Time zone** in Settings, also add
   `-e TZ=Area/City`; without it the restored server runs on UTC.
4. **Check it.** `/api/version` answers, the log shows the migrations
   applying or "Database up to date", and the owner login works. On start, the
   container brings an older backup up to the current schema and re-owns the
   root-owned file.
5. **Put the backups back.** Restore `/boot/config/scripts/bench-db-backup.sh`
   and `bench-backup-verify.sh` and their `/boot/config/go` lines (a copy of
   the flash drive has them), then run the backup script once by hand. After
   that, normal updates go through `deploy.ps1` again.

The in-app `GET /api/cron/backup` endpoint still works for a manual snapshot
(`bench-YYYY-MM-DD.db`); it only ever prunes its own files and keeps its 7
newest.

## 5. Updating Moonlight

Releases go through `deploy.ps1` from a fresh clone of `master`, on the
Windows dev machine:

```powershell
git clone https://github.com/eqtitan/moonlight-repair.git moonlight-deploy
cd moonlight-deploy
.\deploy.ps1 -UnraidHost your-server-ip               # or -PreflightOnly to stop before the swap
```

It builds `moonlight:<package.json version>` on Unraid, snapshots the database
(`backups/bench-pre-<version>-deploy-*.db`), starts the new image against a
copy of that snapshot, and only then swaps the live container. If the new one
isn't healthy within 60s, it puts the previous container back. It carries
`PUBLIC_URL`, `TRUSTED_PROXY_HEADER` and `TZ` over if they're set.

Afterwards, confirm with `curl http://your-server-ip:7070/api/version` and
record the deploy in your own log (date, version, commit, how to roll back).

### Versions and rolling back

Releases are tagged `vX.Y.Z`, with a GitHub release holding that version's
CHANGELOG notes (`gh release list`). The first
tagged release in this repository is `v0.15.0`. Keep the previous image on the
server so you can go back quickly. To go back further, clone
the tag (`git clone --branch vX.Y.Z ...`) and build it on Unraid (step 1), or
run `deploy.ps1` from that clone. If the newer version migrated the database,
restore its `bench-pre-<version>-deploy-*.db` snapshot first.

## 6. Unraid Community Apps (optional template)

If you prefer the Unraid GUI instead of SSH, use these settings in the template editor:

| Field | Value |
|---|---|
| Name | moonlight |
| Repository | moonlight:0.15.0 (use the version you built, not `latest`) |
| Port | 7070 → 3000 |
| Path | /mnt/user/appdata/moonlight → /data |
| DATABASE_URL | file:/data/bench.db |
| JWT_SECRET | (your generated secret) |
| NEXTAUTH_URL | http://your-server-ip:7070 |
| CRON_SECRET | (your generated secret) |
| PUBLIC_URL | *(optional)* the public `https://` address customers use, when Moonlight is published through Cloudflare Tunnel |
| TRUSTED_PROXY_HEADER | *(optional)* `cf-connecting-ip` when Moonlight is published through Cloudflare Tunnel |
| TZ | *(optional)* the server's time zone, e.g. `Europe/London`. The image's default is `UTC`. A **Time zone** saved in Settings takes precedence over this. It decides day boundaries (reports, the dashboard, reminder due dates) and printed times. `deploy.ps1` carries it over to the new container. |

### Set your time zone when upgrading from 0.14.0 or earlier

Up to 0.14.0 the image's time zone was `America/New_York`. From 0.15.0 it is
`UTC`. If you upgrade by hand with `docker run` or Docker Compose and have no
zone saved, day boundaries and printed times move to UTC. Do one of these:

- after upgrading, pick your zone under **Time zone** in Settings, or
- pass `-e TZ=Area/City` to `docker run` (with Compose, add `TZ=Area/City` to
  `.env`).

Moonlight uses the zone saved in Settings first, then `TZ`, then UTC.
`deploy.ps1` carries the running container's `TZ` over, so an upgrade through it
keeps the zone you had.

### Check the `JWT_SECRET` length before upgrading from 0.12.0 or earlier

Since 0.12.1 the container refuses to start if `JWT_SECRET` is under 32
characters. This prints the length on the running container, not the secret:

```bash
docker inspect moonlight --format '{{range .Config.Env}}{{println .}}{{end}}' \
  | grep '^JWT_SECRET=' | cut -d= -f2- | tr -d '\n' | wc -c
```

- **32 or more:** nothing to do. Keep the same value.
- **Under 32:** stay on your current version. Don't just swap in a longer
  secret: it is also the key for stored device passwords, and a new value makes
  them permanently unreadable. Copy the passwords you still need out of
  Moonlight before you change it.

### Behind a reverse proxy (`TRUSTED_PROXY_HEADER`)

Moonlight can't see a caller's real IP on its own: Next.js passes along whatever
`X-Forwarded-For` the caller sends. Per-IP rate limits are therefore
best-effort, and the protections that matter don't depend on IP (per-account
login lockout, a shop-wide booking cap, and long random status codes). If Moonlight is
published through a proxy that sets a trustworthy client-IP header, pass that
header's name, e.g. `-e TRUSTED_PROXY_HEADER=cf-connecting-ip` for Cloudflare
Tunnel, to make per-IP limits exact. Leave it unset otherwise.

### Public customer links (`PUBLIC_URL`)

Customer links (status texts and emails, device QR labels) and the address
Square signs webhooks with are built from `PUBLIC_URL`, falling back to
`NEXTAUTH_URL` when it's unset. Keep `NEXTAUTH_URL` on the LAN address staff
use. An `https://` value there makes the login cookie HTTPS-only, so staff
on plain `http://` would be signed straight back out. Set `PUBLIC_URL` to the
public address (e.g. `https://status.yourshop.com`) once the tunnel works, and
give Square that address plus `/api/webhooks/square`.

Publish only the customer paths through the tunnel: `/status`, `/book`,
`/api/webhooks`, `/api/version`, `/_next` and `/favicon.ico`. Add a catch-all
404 for everything else, so the staff login never reaches the internet.

`deploy.ps1` carries `PUBLIC_URL` and `TRUSTED_PROXY_HEADER` over to the new
container when the running one has them. If they don't arrive unchanged, it
aborts at the preflight or rolls back the live swap.

## Port reference

Moonlight runs on port **7070**.

If 7070 is taken on your server, change the host side of the mapping
(`-p <port>:3000`) and use the same port in `NEXTAUTH_URL`. `deploy.ps1` and
`ops/moonlight-reminders.sh` assume 7070, so change it there too.
