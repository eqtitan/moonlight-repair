#!/bin/sh
set -e

# The container starts as root only to fix ownership of the /data volume,
# then runs migrations and the app as the unprivileged "node" user.
# Anything in /data not owned by node gets handed over on every start:
# data from images before 0.5.0 (which ran as root), and files put there
# as root on the host later, e.g. a backup restored with cp. A root-owned
# bench.db inside a node-owned /data would otherwise be read-only to the
# app. Only mismatched files are touched, so normal starts do no work.
if [ "$(id -u)" = "0" ]; then
  changed=$(find /data ! -user node -print -exec chown node:node {} + | wc -l)
  [ "$changed" -gt 0 ] && echo "entrypoint: gave $changed path(s) in /data to the node user"
  exec su-exec node "$0" "$@"
fi

# JWT_SECRET signs sessions and derives the device-password encryption key, so a
# short one is a real weakness. README_UNRAID.md generates 64 hex characters.
if [ "${#JWT_SECRET}" -lt 32 ]; then
  echo "entrypoint: JWT_SECRET must be at least 32 characters (use: openssl rand -hex 32)" >&2
  echo "entrypoint: changing it logs everyone out and makes stored device passwords unreadable, so keep your existing value if it is already 32+ characters." >&2
  exit 1
fi

# Apply any pending database migrations
node migrate.js

exec node server.js
