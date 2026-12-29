import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

import { output, sdkAliases } from "./sdk.mjs"

export { sdkVersion } from "../../config/season-sdk.mjs"
export { output }

const here = fileURLToPath(new URL(".", import.meta.url))
export async function loadSdk() {
  const paths = sdkAliases()
  const [sdk, merkle] = await Promise.all([
    import(pathToFileURL(paths["local-season-sdk"])),
    import(pathToFileURL(paths["local-season-merkle"])),
  ])
  return { sdk, merkle }
}

export async function loadArtifacts() {
  sdkAliases()
  execFileSync("forge", [
    "build",
    "--root",
    here,
    "--contracts",
    ".",
    "--use",
    "0.8.24",
    "--out",
    join(output, "out"),
    "--cache-path",
    join(output, "cache"),
  ])
  const token = JSON.parse(
    readFileSync(join(output, "out/MockUSDC.sol/MockUSDC.json"), "utf8")
  )
  const dist = join(output, "package/dist")
  const abis = JSON.parse(readFileSync(join(dist, "abis.json"), "utf8"))
  const { prizePoolBytecode } = await import(
    pathToFileURL(join(dist, "generated/prizePoolBytecode.js"))
  )
  return {
    token: { abi: token.abi, bytecode: token.bytecode.object },
    factory: {
      abi: abis.PrizePoolFactory,
      bytecode: prizePoolBytecode.PrizePoolFactory,
    },
    edition: {
      abi: abis.PrizePoolEdition,
      bytecode: prizePoolBytecode.PrizePoolEdition,
    },
  }
}
