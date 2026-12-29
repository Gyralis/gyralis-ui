import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import { join } from "node:path"

import { output, sdkVersion } from "./artifacts.mjs"

// sdk-v3.2.0 and its lib/openzeppelin-contracts submodule.
const release = "cccc12b6a4e3cde5464b21b40c16217ab716d4c7"
const openzeppelin = "dc44c9f1a4c3b10af99492eed84f83ed244203f6"
const source = join(output, "source-sdk-v" + sdkVersion)
const mock = join(output, "fast-test-only")
const math = "contracts/prizepools/libraries/PoolMath.sol"

export const fastSchedule = {
  registrationMinutes: 5,
  cancelAfter: 180,
  scoringSeconds: 0,
  publicationSeconds: 60,
  disputeWindow: 60,
  claimWindow: 180,
}

// Only the opt-in test needs Solidity sources. Never change the SDK archive.
function extract(repo, revision, destination, paths) {
  const archive = execFileSync(
    "gh",
    ["api", `repos/${repo}/tarball/${revision}`],
    {
      maxBuffer: 128 * 1024 * 1024,
    }
  )
  const options = { input: archive, maxBuffer: 32 * 1024 * 1024 }
  const listing = execFileSync("tar", ["-tzf", "-"], options).toString()
  const prefix = listing.split("/")[0]
  assert.match(prefix, /^[\w.-]+$/)
  mkdirSync(destination, { recursive: true })
  execFileSync(
    "tar",
    [
      "-xzf",
      "-",
      "-C",
      destination,
      "--strip-components=1",
      ...paths.map((path) => prefix + "/" + path),
    ],
    options
  )
}

function build(root) {
  execFileSync("forge", ["build", "--offline", "--use", "0.8.24"], {
    cwd: root,
    env: { ...process.env, FOUNDRY_PROFILE: "pp" },
    stdio: "inherit",
  })
  const artifact = (name) =>
    JSON.parse(
      readFileSync(join(root, "out-pp", name + ".sol", name + ".json"), "utf8")
    )
  return {
    edition: artifact("PrizePoolEdition"),
    factory: artifact("PrizePoolFactory"),
  }
}

export function acceleratedArtifacts(sdk) {
  if (!existsSync(join(source, math))) {
    extract("Gyralis/contracts-evm", release, source, [
      "contracts/prizepools",
      "foundry.toml",
      "remappings.txt",
    ])
  }
  const dependency = "lib/openzeppelin-contracts"
  if (!existsSync(join(source, dependency, "contracts/proxy/Clones.sol"))) {
    extract(
      "OpenZeppelin/openzeppelin-contracts",
      openzeppelin,
      join(source, dependency),
      ["contracts"]
    )
  }

  const original = build(source)
  for (const name of ["edition", "factory"]) {
    assert.equal(
      original[name].bytecode.object,
      sdk[name].bytecode,
      `Rebuilt ${name} differs from SDK v${sdkVersion}. Stopping before changing timers.`
    )
  }
  for (const path of [
    "contracts/prizepools",
    "foundry.toml",
    "remappings.txt",
    dependency,
  ]) {
    cpSync(join(source, path), join(mock, path), { recursive: true })
  }
  const library = readFileSync(join(source, math), "utf8")
  const dispute = "MIN_DISPUTE_WINDOW = 1 hours;"
  const claim = "MIN_CLAIM_WINDOW = 7 days;"
  assert(library.includes(dispute) && library.includes(claim))
  writeFileSync(
    join(mock, math),
    library
      .replace(dispute, "MIN_DISPUTE_WINDOW = 60 seconds;")
      .replace(claim, "MIN_CLAIM_WINDOW = 180 seconds;")
  )
  const fast = build(mock)
  assert.deepEqual(fast.edition.abi, original.edition.abi)
  assert.equal(fast.factory.bytecode.object, sdk.factory.bytecode)
  assert.notEqual(fast.edition.bytecode.object, sdk.edition.bytecode)
  return {
    ...sdk,
    edition: { ...sdk.edition, bytecode: fast.edition.bytecode.object },
  }
}
