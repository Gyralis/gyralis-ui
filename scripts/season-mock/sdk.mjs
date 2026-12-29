import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import { sdkChecksum, sdkVersion } from "../../config/season-sdk.mjs"

export const output = fileURLToPath(
  new URL("../../.season-mock/", import.meta.url)
)
const archiveName = `gyralis-sdk-${sdkVersion}.tgz`
const dist = join(output, "package/dist")
let aliases

// The app and Vitest share the same verified entry points. Ordinary builds
// disable both aliases without downloading or extracting anything.
export function sdkAliases(enabled = true) {
  if (!enabled)
    return { "local-season-sdk": false, "local-season-merkle": false }
  if (aliases) return aliases
  mkdirSync(output, { recursive: true })
  const archive = join(output, archiveName)
  const cached = existsSync(archive)
  const bytes = cached
    ? readFileSync(archive)
    : execFileSync("gh", [
        "release",
        "download",
        `sdk-v${sdkVersion}`,
        "--repo",
        "Gyralis/contracts-evm",
        "--pattern",
        archiveName,
        "--output",
        "-",
      ])
  if (createHash("sha256").update(bytes).digest("hex") !== sdkChecksum) {
    throw new Error(
      `Invalid checksum for ${archiveName}. Replace it with the official release.`
    )
  }
  if (!cached) writeFileSync(archive, bytes)
  // The edition client is the same export as @gyralis/sdk/pools. Extract only
  // its runtime dependencies so the app never bundles operator or blob tooling.
  execFileSync("tar", [
    "-xzf",
    archive,
    "-C",
    output,
    "package/package.json",
    "package/dist/abis.json",
    "package/dist/generated/prizePoolBytecode.js",
    "package/dist/prizePoolClient.js",
    "package/dist/merkle/index.js",
    "package/dist/generated/abis.js",
    "package/dist/poolErrors.js",
    "package/dist/errorsCore.js",
  ])
  aliases = {
    "local-season-sdk": join(dist, "prizePoolClient.js"),
    "local-season-merkle": join(dist, "merkle/index.js"),
  }
  return aliases
}
