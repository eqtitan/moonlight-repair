<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Versioning

- Moonlight follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) + [SemVer](https://semver.org/). `package.json`'s `version` field is the single source of truth — every other place (Docker tag, `/api/version`, `CHANGELOG.md` headers) either reads it directly or must be kept in sync with it by hand at release time.
- Every user-visible change lands first under `## [Unreleased]` in `CHANGELOG.md`. When cutting a release, rename `[Unreleased]` to the new version + date, and open a fresh empty `[Unreleased]` above it.
- Bump `minor` for new capability, `patch` for fixes only, and treat `0.x` as pre-1.0 (breaking changes allowed between minors).

## Build & Deploy

Full step-by-step instructions live in [README_UNRAID.md](README_UNRAID.md). Summary:

1. Merge the change PR(s) to `master`. CI must be green: type check, unit tests, build, Playwright end-to-end tests, and audit.
2. Open a release PR: bump `package.json` (and the lockfile), cut `[Unreleased]` into `[x.y.z] — date` in `CHANGELOG.md`, add the README roadmap line, and point the README_UNRAID/compose examples at the new tag. Merge it when green.
3. From a **fresh clone of master** (never a working copy with local changes), run `.\deploy.ps1 -UnraidHost your-server-ip`, replacing `your-server-ip` with the server's address. It syncs the source, builds `moonlight:<version>` on Unraid, takes a WAL-safe DB snapshot, runs a preflight of the new image against a copy of that snapshot, then swaps the container and rolls back by itself if the new one isn't healthy. `-PreflightOnly` stops before the swap.
4. Check live: `curl http://your-server-ip:7070/api/version` shows the new version and commit, and the container is healthy.
5. **Record the deploy in your own log**: date, version, git SHA, what was verified, and how to roll back. Never skip this on a production deploy.
6. **Tag the deployed commit and publish a release:** `git tag -a vX.Y.Z <deployed sha> -m "Moonlight vX.Y.Z"`, `git push origin vX.Y.Z`, then `gh release create vX.Y.Z --notes-file <that version's CHANGELOG section>`. Tag every release this way.

### Docker Run Command

See README_UNRAID.md step 2 for the full `docker run` invocation (env vars, volume mount, port). The image tag must match the version you just built — do not reuse a stale tag or fall back to `latest`.
