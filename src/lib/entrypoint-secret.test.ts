import { spawnSync } from "child_process"
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

// Runs the real docker-entrypoint.sh with stand-ins for `node` (records its
// arguments) and `id` (reports a non-root user, so the root-only step is skipped).
describe.skipIf(process.platform === "win32")("docker-entrypoint.sh JWT_SECRET check", () => {
  let dir: string

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "moonlight-entrypoint-"))
    const stub = (name: string, body: string) => {
      writeFileSync(path.join(dir, name), `#!/bin/sh\n${body}\n`)
      chmodSync(path.join(dir, name), 0o755)
    }
    stub("node", `echo "$@" >> "${dir}/calls"`)
    stub("id", "echo 1000")
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  function start(secret?: string) {
    const r = spawnSync("sh", [path.resolve("docker-entrypoint.sh")], {
      encoding: "utf8",
      env: { NODE_ENV: "test", PATH: `${dir}:${process.env.PATH}`, ...(secret === undefined ? {} : { JWT_SECRET: secret }) },
    })
    const calls = path.join(dir, "calls")
    return { status: r.status, stderr: r.stderr, calls: existsSync(calls) ? readFileSync(calls, "utf8").trim().split("\n") : [] }
  }

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["31 characters", "a".repeat(31)],
  ])("refuses to start when the secret is %s, before touching the database", (_name, secret) => {
    const r = start(secret)
    expect(r.status).toBe(1)
    expect(r.stderr).toContain("JWT_SECRET must be at least 32 characters")
    expect(r.calls).toEqual([])
  })

  it("never prints the secret it refuses", () => {
    expect(start("hunter2-too-short").stderr).not.toContain("hunter2")
  })

  it.each([32, 64])("migrates, then starts the server with %i characters", (length) => {
    const r = start("a".repeat(length))
    expect(r.status).toBe(0)
    expect(r.calls).toEqual(["migrate.js", "server.js"])
  })
})
