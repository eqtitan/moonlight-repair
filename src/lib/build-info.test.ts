import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import packageJson from "../../package.json"

describe("build-info", () => {
  const originalGitSha = process.env.GIT_SHA
  const originalBuildTime = process.env.BUILD_TIME

  afterEach(() => {
    if (originalGitSha === undefined) delete process.env.GIT_SHA
    else process.env.GIT_SHA = originalGitSha
    if (originalBuildTime === undefined) delete process.env.BUILD_TIME
    else process.env.BUILD_TIME = originalBuildTime
    vi.resetModules()
  })

  it("falls back to 'unknown' when GIT_SHA / BUILD_TIME are not set", async () => {
    delete process.env.GIT_SHA
    delete process.env.BUILD_TIME
    vi.resetModules()
    const { getBuildInfo } = await import("./build-info")
    const info = getBuildInfo()
    expect(info.gitSha).toBe("unknown")
    expect(info.buildTime).toBe("unknown")
  })

  it("reads gitSha / buildTime from the environment when set", async () => {
    process.env.GIT_SHA = "abc1234"
    process.env.BUILD_TIME = "2026-07-06T12:00:00Z"
    vi.resetModules()
    const { getBuildInfo } = await import("./build-info")
    const info = getBuildInfo()
    expect(info.gitSha).toBe("abc1234")
    expect(info.buildTime).toBe("2026-07-06T12:00:00Z")
  })

  it("always reflects package.json's version, never a hardcoded duplicate", async () => {
    vi.resetModules()
    const { version } = await import("./build-info")
    expect(version).toBe(packageJson.version)
  })
})
