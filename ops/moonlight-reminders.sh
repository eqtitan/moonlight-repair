#!/bin/bash
# Moonlight daily reminders run (appointment reminders for tomorrow + due
# service reminders). Installed on the Unraid host as
# /boot/config/scripts/moonlight-reminders.sh and registered in /boot/config/go:
#
#   install -m 755 /boot/config/scripts/moonlight-reminders.sh /usr/local/bin/moonlight-reminders.sh
#   (crontab -l 2>/dev/null | grep -v "moonlight-reminders"; echo "0 9 * * * /usr/local/bin/moonlight-reminders.sh >/dev/null 2>&1") | crontab -
#
# Nothing is sent unless "Automatic sending" is on in Moonlight (Reminders
# page); while it's off the app answers {"skipped": ...} and this just logs it.
# CRON_SECRET is read from the running container each time, never stored here.
#
# Overridable for testing: CONTAINER, PORT, LOG.
CONTAINER=${CONTAINER:-moonlight}
PORT=${PORT:-7070}
LOG=${LOG:-/mnt/user/appdata/moonlight/backups/logs/reminders.log}

log() { mkdir -p "$(dirname "$LOG")"; echo "$(date '+%F %T') $*" >> "$LOG"; }

secret=$(docker inspect "$CONTAINER" --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | sed -n 's/^CRON_SECRET=//p')
if [ -z "$secret" ]; then
  log "ERROR: no CRON_SECRET on container '$CONTAINER' (is it running?)"
  exit 1
fi

body=$(curl -s -m 120 -w '\n%{http_code}' -H "x-cron-secret: $secret" "http://localhost:$PORT/api/cron/reminders")
code=${body##*$'\n'}
body=${body%$'\n'*}
if [ "$code" != "200" ]; then
  log "ERROR: HTTP ${code:-no answer}: $body"
  exit 1
fi
log "ok: $body"
