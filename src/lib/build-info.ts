// Build/version metadata surfaced at /api/version.
//
// version:   read from package.json directly (bundled at build time by webpack via
//            resolveJsonModule) so it can never drift from a hand-maintained duplicate.
// gitSha:    injected as a Docker build ARG -> ENV (see Dockerfile). Falls back to
//            "unknown" for local `npm run dev` / `npm run build` where it isn't set.
// buildTime: same mechanism — an ISO-8601 UTC timestamp set at `docker build` time.
import packageJson from "../../package.json"

export const version: string = packageJson.version
export const gitSha: string = process.env.GIT_SHA ?? "unknown"
export const buildTime: string = process.env.BUILD_TIME ?? "unknown"

export function getBuildInfo() {
  return { version, gitSha, buildTime }
}
