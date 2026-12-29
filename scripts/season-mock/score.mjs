import { readFile, rename, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { createPublicClient, formatUnits, http } from "viem"
import { anvil } from "viem/chains"

import { loadSdk, output, sdkVersion } from "./artifacts.mjs"
import { buildLeaderboard } from "./leaderboard.mjs"

export async function scoreActiveSeason() {
  const manifest = JSON.parse(
    await readFile(join(output, "deployment.json"), "utf8")
  )
  const rpc = anvil.rpcUrls.default.http[0]
  if (
    manifest.rpcUrl !== rpc ||
    manifest.chainId !== anvil.id ||
    manifest.sdkVersion !== sdkVersion
  )
    throw new Error("Expected the active local Season on Anvil.")
  const client = createPublicClient({
    chain: anvil,
    transport: http(rpc, { batch: true, retryCount: 0 }),
  })
  const { sdk } = await loadSdk()
  const board = await buildLeaderboard(client, manifest, sdk)
  await saveLeaderboard(board)
}

export async function saveLeaderboard(board) {
  const file = join(output, "leaderboard.json")
  const temp = file + "." + process.pid + ".tmp"
  await writeFile(temp, JSON.stringify(board, null, 2) + "\n")
  await rename(temp, file)
  console.log(
    `Mock scores at block ${board.snapshotBlock} · ${
      board.rows.length
    } entries · ${formatUnits(BigInt(board.poolRaw), 6)} mUSDC`
  )
  console.table(
    board.rows.map(({ rank, account, score, prizeRaw }) => ({
      rank,
      account,
      score,
      mUSDC: formatUnits(BigInt(prizeRaw), 6),
    }))
  )
  console.log(`Saved ${file}. No results published on-chain.`)
}
