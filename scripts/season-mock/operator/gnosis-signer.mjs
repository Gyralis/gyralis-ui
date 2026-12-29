import { readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { parseEnv } from "node:util"
import { privateKeyToAccount } from "viem/accounts"

import { output } from "../artifacts.mjs"

function check(condition, message) {
  if (!condition) throw new Error(message)
}

export function gnosisSigner() {
  const path = join(output, "gnosis-deployer.env")
  check(
    (statSync(path).mode & 0o077) === 0,
    "Restrict the deployer file to its owner."
  )
  const key = parseEnv(readFileSync(path, "utf8")).GNOSIS_DEPLOYER_PK?.trim()
  check(
    /^(0x)?[0-9a-fA-F]{64}$/.test(key ?? ""),
    "Dedicated deployer is not configured."
  )
  try {
    return privateKeyToAccount(key.startsWith("0x") ? key : "0x" + key)
  } catch {
    throw new Error("Invalid dedicated deployer key.")
  }
}
