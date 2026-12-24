# Node 22 LTS (Node 20 reached end-of-life in April 2026).
FROM node:22-alpine AS base

# ── deps stage ──────────────────────────────────────────────────────────────
FROM base AS deps
RUN apk add --no-cache libc6-compat python3 make g++
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# ── builder stage ────────────────────────────────────────────────────────────
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Generate Prisma client with production DB path
ENV DATABASE_URL="file:/data/bench.db"
ENV JWT_SECRET="build-placeholder"
ENV NEXTAUTH_URL="http://localhost:7070"

RUN npx prisma generate
RUN npm run build

# ── runner stage ─────────────────────────────────────────────────────────────
FROM base AS runner
WORKDIR /app

# No compilers at runtime: better-sqlite3 is compiled in the deps stage and
# copied in below. su-exec lets the entrypoint drop from root to "node".
RUN apk add --no-cache su-exec

COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static

# Copy native better-sqlite3 addon and generated Prisma client
COPY --from=builder /app/node_modules/better-sqlite3 ./node_modules/better-sqlite3
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=builder /app/src/generated ./src/generated

# Copy prisma schema + migrations (needed by custom migrate.js runner)
COPY --from=builder /app/prisma ./prisma

# Copy lightweight custom migration runner (no Prisma CLI needed)
COPY --from=builder /app/migrate.js ./migrate.js

# One-off maintenance scripts run with `docker exec moonlight node scripts/…`
# (e.g. the PC Repair Tracker import). Not run at startup.
COPY --from=builder /app/scripts ./scripts

# Entrypoint script: run migrations then start
COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh

# The app runs as "node", so everything in /app must be world-readable no
# matter how the build context arrived. deploy.ps1's scp from Windows
# creates directories as 700, which makes /app/prisma/migrations unreadable
# and crash-loops the container.
RUN chmod -R a+rX /app && mkdir -p /data && chown node:node /data
VOLUME ["/data"]
EXPOSE 3000

# Liveness probe for `docker ps` / Unraid. /api/version is public and does
# no database work, so a slow query can't make the container look dead.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/version').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

# Version metadata: passed in at `docker build --build-arg ...` time and baked into
# the runtime image's environment, so src/lib/build-info.ts (read by /api/version)
# reports the exact commit + build time of the image actually running, with no
# manual bookkeeping required. Defaults keep local/dev builds working unchanged.
ARG GIT_SHA=unknown
ARG BUILD_TIME=unknown
ENV GIT_SHA=$GIT_SHA
ENV BUILD_TIME=$BUILD_TIME

# Day boundaries (reports, "today" on the dashboard, reminder due dates) and
# printed times use the shop's time zone, which is chosen at setup and saved in
# the database. TZ is only the fallback when none is saved (-e TZ=... to change
# it). Node reads TZ through its built-in ICU data, so no tzdata package is needed.
ENV TZ=UTC

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
ENV DATABASE_URL="file:/data/bench.db"

ENTRYPOINT ["./docker-entrypoint.sh"]
