#Requires -Version 5.1
<#
.SYNOPSIS
    Sync Moonlight source to Unraid and rebuild the container.

.DESCRIPTION
    Scps src/, prisma/, and root config files to Unraid, builds a new
    Docker image tagged with the package.json version, and hot-swaps the
    running container. Run from the moonlight project root.

    Matches Moonlight's run config: no custom Docker network, a single
    volume mount, and env vars passed individually rather than via
    --env-file. Secret values (JWT_SECRET, CRON_SECRET, etc.) are
    extracted from the currently-running container and re-used entirely
    on the remote side -- they never pass through this local PowerShell
    process or get printed to its output.

.PARAMETER NoSync
    Skip the SCP step (useful when only re-deploying a previously synced build).

.PARAMETER NoBuild
    Skip the Docker build step and re-use the image already on Unraid.

.PARAMETER PreflightOnly
    Sync, build, snapshot and preflight the new image against a copy of the
    database, then stop without touching the live container. Use it to
    rehearse a release through the exact same path a real deploy takes.

.EXAMPLE
    .\deploy.ps1 -UnraidHost your-server-ip
    .\deploy.ps1 -UnraidHost your-server-ip -NoSync   # rebuild + redeploy without re-syncing files
#>
param(
    [switch]$NoSync,
    [switch]$NoBuild,
    [switch]$PreflightOnly,
    [string]$UnraidHost = "your-server-ip"
)

$ErrorActionPreference = "Stop"

# -- Config -------------------------------------------------------------
$UNRAID  = "root@$UnraidHost"
$REMOTE  = "/mnt/cache/appdata/moonlight-deploy"
$IMAGE   = "moonlight"
$PORT    = "7070:3000"
$DATA_VOLUME = "/mnt/user/appdata/moonlight:/data"
$DATA_HOST   = $DATA_VOLUME.Split(":")[0]

# -- Version from package.json -------------------------------------------
if (-not (Test-Path "package.json")) {
    Write-Error "Run deploy.ps1 from the moonlight project root (package.json not found)."
    exit 1
}
$pkg     = Get-Content "package.json" -Raw | ConvertFrom-Json
$version = $pkg.version
$tag     = "$version"

Write-Host ""
Write-Host "  Moonlight deploy  ->  $IMAGE`:$tag  ->  $UNRAID" -ForegroundColor Cyan
Write-Host ""

# -- 1. Sync source -------------------------------------------------------
if (-not $NoSync) {
    Write-Host "[1/3] Syncing source files..."

    & ssh -o StrictHostKeyChecking=accept-new $UNRAID "mkdir -p $REMOTE && rm -rf $REMOTE/src $REMOTE/prisma $REMOTE/public $REMOTE/scripts"
    if ($LASTEXITCODE -ne 0) { Write-Error "Failed to prep remote build dir"; exit 1 }

    # Everything the Dockerfile COPYs or the build type-checks. scripts/ holds the
    # one-off maintenance scripts (0.11.0+): the image copies it, and a unit test
    # in src/ imports from it, so the build fails without it.
    $dirs = @("src", "prisma", "public", "scripts")
    foreach ($dir in $dirs) {
        if (Test-Path $dir) {
            Write-Host "      $dir/"
            & scp -o StrictHostKeyChecking=accept-new -r $dir "${UNRAID}:${REMOTE}/"
            if ($LASTEXITCODE -ne 0) { Write-Error "SCP failed: $dir"; exit 1 }
        }
    }

    $files = @(
        "package.json",
        "package-lock.json",
        "next.config.ts",
        "tsconfig.json",
        "postcss.config.mjs",
        "Dockerfile",
        "migrate.js",
        "prisma.config.ts",
        "docker-entrypoint.sh",
        "components.json"
    )
    foreach ($file in $files) {
        if (Test-Path $file) {
            Write-Host "      $file"
            & scp -o StrictHostKeyChecking=accept-new $file "${UNRAID}:${REMOTE}/$file"
            if ($LASTEXITCODE -ne 0) { Write-Error "SCP failed: $file"; exit 1 }
        }
    }

    # scp -r from Windows creates directories as 700; the image runs as a
    # non-root user (0.5.0+), so make the build context world-readable.
    & ssh -o StrictHostKeyChecking=accept-new $UNRAID "chmod -R a+rX $REMOTE"
    if ($LASTEXITCODE -ne 0) { Write-Error "Failed to normalize permissions in $REMOTE"; exit 1 }

    Write-Host "      Done." -ForegroundColor Green
    Write-Host ""
}

# -- 2. Docker build --------------------------------------------------------
if (-not $NoBuild) {
    Write-Host "[2/3] Building $IMAGE`:$tag on Unraid (this can take a few minutes)..."

    $gitSha = (git rev-parse --short HEAD).Trim()
    $buildTime = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")

    # set -o pipefail: without it, the exit code reflects the trailing
    # `tail`, not docker build, masking a failed build. Single-line remote command,
    # no backslash-continuation here-strings (those don't survive
    # PowerShell-to-Linux-shell CRLF translation over SSH reliably).
    $buildRemoteCmd = "set -o pipefail; cd $REMOTE && docker build --build-arg GIT_SHA=$gitSha --build-arg BUILD_TIME=$buildTime -t ${IMAGE}:${tag} . 2>&1 | tail -40"
    & ssh -o StrictHostKeyChecking=accept-new $UNRAID $buildRemoteCmd
    if ($LASTEXITCODE -ne 0) {
        Write-Host ""
        Write-Host "Build failed. Output above; full log also available via:" -ForegroundColor Red
        Write-Host "  ssh $UNRAID `"cd $REMOTE && docker build --build-arg GIT_SHA=$gitSha --build-arg BUILD_TIME=$buildTime -t ${IMAGE}:${tag} .`"" -ForegroundColor Yellow
        exit 1
    }

    # Belt-and-suspenders: confirm the image actually exists before touching
    # the running container, regardless of what the build's exit code says.
    $imageCheck = & ssh -o StrictHostKeyChecking=accept-new $UNRAID "docker images -q ${IMAGE}:${tag}"
    if ([string]::IsNullOrWhiteSpace($imageCheck)) {
        Write-Error "Build reported success but ${IMAGE}:${tag} does not exist on Unraid. Aborting before touching the live container."
        exit 1
    }

    Write-Host "      Build succeeded and image verified present." -ForegroundColor Green
    Write-Host ""
}

# -- 3. Redeploy container ---------------------------------------------------
# Entire swap (extract secrets from the running container, rename-not-remove
# the old one, start the new one, health-check, roll back on failure) runs
# as a single remote bash script so env var VALUES never pass through this
# PowerShell process or get printed to its output -- only PASS/FAIL and
# non-secret status make it back here.
Write-Host "[3/3] Redeploying container..."

$preflightStop = if ($PreflightOnly) { 'echo "PREFLIGHT_ONLY_DONE"; exit 0' } else { "" }

$swapScript = @"
set -e
DATABASE_URL=`$(docker inspect moonlight --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | grep '^DATABASE_URL=' | cut -d= -f2-)
JWT_SECRET=`$(docker inspect moonlight --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | grep '^JWT_SECRET=' | cut -d= -f2-)
NEXTAUTH_URL=`$(docker inspect moonlight --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | grep '^NEXTAUTH_URL=' | cut -d= -f2-)
CRON_SECRET=`$(docker inspect moonlight --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | grep '^CRON_SECRET=' | cut -d= -f2-)

if [ -z "`$DATABASE_URL" ] || [ -z "`$JWT_SECRET" ] || [ -z "`$NEXTAUTH_URL" ] || [ -z "`$CRON_SECRET" ]; then
  echo "SWAP_ABORT: one or more required env vars came back empty from the running container"
  exit 1
fi

# Pre-deploy snapshot: a new image may run migrations on start, so take a
# WAL-safe copy first and refuse to deploy without one.
SNAP_DIR=$DATA_HOST/backups
SNAP=`$SNAP_DIR/bench-pre-$tag-deploy-`$(date +%Y%m%d%H%M%S).db
mkdir -p "`$SNAP_DIR"
# The -s check matters: sqlite3 silently creates an empty database for a
# missing file, which would pass integrity_check (and leave an empty
# bench.db behind). The migrations-table query proves it's a real Moonlight DB.
if [ ! -s $DATA_HOST/bench.db ] \
  || ! sqlite3 $DATA_HOST/bench.db ".backup '`$SNAP'" \
  || ! sqlite3 "`$SNAP" "PRAGMA integrity_check;" | grep -q '^ok`$' \
  || ! sqlite3 "`$SNAP" "SELECT count(*) FROM _prisma_migrations;" | grep -q '^[1-9]'; then
  rm -f "`$SNAP"
  echo "SWAP_ABORT: pre-deploy database snapshot failed; live container untouched"
  exit 1
fi
echo "SNAPSHOT: `$SNAP"

# From here on, failures are handled explicitly. Under `set -e` a failed
# curl or docker run would otherwise end the script before the rollback below
# ran, leaving the old container stopped.
set +e

# Optional settings (PUBLIC_URL, TRUSTED_PROXY_HEADER, TZ) are carried over
# from the running container; dropping them would, for example, point customer
# links back at the LAN address. OPT_EXPECT is the exact NAME=value list each
# new container must end up with. TZ stays last: see below.
OPTIONAL_VARS="PUBLIC_URL TRUSTED_PROXY_HEADER TZ"
envof() { docker inspect "`$1" --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | grep "^`$2=" | cut -d= -f2-; }
opt_env_of() {
  for v in `$OPTIONAL_VARS; do
    val=`$(envof "`$1" "`$v")
    [ -n "`$val" ] && echo "`$v=`$val"
  done
  return 0
}
OPT_EXPECT=`$(opt_env_of moonlight)
for v in `$OPTIONAL_VARS; do
  echo "`$OPT_EXPECT" | grep -q "^`$v=" && echo "CARRIED: `$v"
done
# The image itself reports TZ=UTC, so a running container without TZ must
# end up with exactly that.
if [ -z "`$(envof moonlight TZ)" ]; then
  OPT_EXPECT=`$(printf '%s\nTZ=UTC' "`$OPT_EXPECT" | sed '/^`$/d')
fi
OPT_ENV=()
while IFS= read -r line; do
  [ -n "`$line" ] && OPT_ENV+=(-e "`$line")
done <<< "`$OPT_EXPECT"

# Poll /api/version on a port for up to 60s.
wait_healthy() {
  for i in `$(seq 1 30); do
    [ "`$(curl -s -o /dev/null -m 3 -w '%{http_code}' http://localhost:`$1/api/version)" = "200" ] && return 0
    sleep 2
  done
  return 1
}

# Preflight: start the new image on a private port against a copy of the
# snapshot just taken (migrations run on the copy only). If it doesn't come
# up healthy, stop here with the live container untouched.
PF_DIR=/tmp/bench-preflight
rm -rf "`$PF_DIR"; mkdir -p "`$PF_DIR"; cp "`$SNAP" "`$PF_DIR/bench.db"
docker rm -f moonlight-preflight >/dev/null 2>&1
docker run -d --name moonlight-preflight -p 127.0.0.1:7079:3000 -v "`$PF_DIR":/data \
  -e DATABASE_URL=file:/data/bench.db -e JWT_SECRET="`$JWT_SECRET" \
  -e NEXTAUTH_URL="`$NEXTAUTH_URL" -e CRON_SECRET="`$CRON_SECRET" \
  "`${OPT_ENV[@]}" \
  ${IMAGE}:${tag} >/dev/null
if ! wait_healthy 7079; then
  echo "PREFLIGHT_LOG:"
  docker logs --tail 15 moonlight-preflight 2>&1 | sed 's/^/    /'
  docker rm -f moonlight-preflight >/dev/null 2>&1; rm -rf "`$PF_DIR"
  echo "SWAP_ABORT: new image failed its preflight against a copy of the database; live container untouched"
  exit 1
fi
if [ "`$(opt_env_of moonlight-preflight)" != "`$OPT_EXPECT" ]; then
  docker rm -f moonlight-preflight >/dev/null 2>&1; rm -rf "`$PF_DIR"
  echo "SWAP_ABORT: optional settings did not carry over to the new container; live container untouched"
  exit 1
fi
docker rm -f moonlight-preflight >/dev/null 2>&1; rm -rf "`$PF_DIR"
echo "PREFLIGHT_OK"
$preflightStop

rollback() {
  echo "SWAP_UNHEALTHY: `$1"
  docker logs --tail 15 moonlight 2>&1 | sed 's/^/    /'
  docker rm -f moonlight >/dev/null 2>&1
  docker rename moonlight-previous moonlight && docker start moonlight >/dev/null
  if wait_healthy 7070; then echo "ROLLED_BACK_OK"; else echo "ROLLBACK_FAILED: previous container is not healthy either"; fi
  exit 1
}

docker stop moonlight >/dev/null 2>&1
if ! docker rename moonlight moonlight-previous; then
  docker start moonlight >/dev/null 2>&1
  echo "SWAP_ABORT: could not rename the running container; restarted it"
  exit 1
fi

docker run -d \
  --name moonlight \
  -p $PORT \
  -v $DATA_VOLUME \
  -e DATABASE_URL="`$DATABASE_URL" \
  -e JWT_SECRET="`$JWT_SECRET" \
  -e NEXTAUTH_URL="`$NEXTAUTH_URL" \
  -e CRON_SECRET="`$CRON_SECRET" \
  "`${OPT_ENV[@]}" \
  --restart unless-stopped \
  ${IMAGE}:${tag} >/dev/null || rollback "new container failed to start"

wait_healthy 7070 || rollback "no healthy /api/version within 60s"
[ "`$(opt_env_of moonlight)" = "`$OPT_EXPECT" ] || rollback "optional settings did not carry over"

docker rm moonlight-previous >/dev/null 2>&1
echo "SWAP_OK"
"@

$swapScriptPath = [System.IO.Path]::GetTempFileName()
# Force LF line endings -- CRLF in a bash script sent to a Linux remote
# shell breaks it.
[System.IO.File]::WriteAllText($swapScriptPath, $swapScript.Replace("`r`n", "`n"))

& scp -o StrictHostKeyChecking=accept-new $swapScriptPath "${UNRAID}:/tmp/bench-swap.sh"
$result = & ssh -o StrictHostKeyChecking=accept-new $UNRAID "bash /tmp/bench-swap.sh; rm -f /tmp/bench-swap.sh"
Remove-Item $swapScriptPath -ErrorAction SilentlyContinue

if ($PreflightOnly -and $result -contains "PREFLIGHT_ONLY_DONE") {
    Write-Host ""
    Write-Host "  Preflight passed: $IMAGE`:$tag started healthy against a copy of the database." -ForegroundColor Green
    Write-Host "  Live container untouched. Run without -PreflightOnly to deploy." -ForegroundColor Green
    $result | Where-Object { $_ -like "SNAPSHOT:*" -or $_ -like "CARRIED:*" } | ForEach-Object { Write-Host "  $_" }
    exit 0
}

if ($result -notcontains "SWAP_OK") {
    # Say what actually happened -- the old message claimed a rollback even
    # when the remote script had died before reaching it.
    Write-Host ""
    if ($result | Where-Object { $_ -like "SWAP_ABORT*" }) {
        Write-Host "  Deploy aborted before the live container was touched. Moonlight is still on the previous version." -ForegroundColor Red
    } elseif ($result -contains "ROLLED_BACK_OK") {
        Write-Host "  Deploy failed; rolled back to the previous container, which is healthy." -ForegroundColor Red
    } else {
        Write-Host "  DEPLOY FAILED AND BENCH MAY BE DOWN. Check now: ssh $UNRAID `"docker ps -a | grep moonlight`"" -ForegroundColor Red
    }
    Write-Host "  Remote output:" -ForegroundColor Yellow
    $result | ForEach-Object { Write-Host "    $_" -ForegroundColor Yellow }
    exit 1
}

Write-Host ""
Write-Host "  Moonlight $tag is live and healthy at http://${UnraidHost}:7070" -ForegroundColor Green
$result | Where-Object { $_ -like "SNAPSHOT:*" } | ForEach-Object { Write-Host "  Pre-deploy $_" }
$result | Where-Object { $_ -like "CARRIED:*" } | ForEach-Object { Write-Host "  Setting $_" }
Write-Host "  Remember to append a row to your own deploy log" -ForegroundColor Yellow
Write-Host ""
