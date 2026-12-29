import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import { parseArgs } from "node:util"
import { createPublicClient, erc20Abi, formatUnits, http, zeroHash } from "viem"
import { gnosis } from "viem/chains"

import { currentSeason, gnosisMock } from "../../config/gnosis-season.mjs"
import { loadSdk, output } from "./artifacts.mjs"

const { values, positionals } = parseArgs({
  options: { watch: { type: "boolean" } },
  allowPositionals: true,
})
const id = Number(positionals[0] ?? currentSeason.editionId)
assert(
  positionals.length <= 1 && Number.isSafeInteger(id) && id > 0,
  "Usage: pnpm season:gnosis:status [edition] [--watch]"
)
// The first rehearsal predates the numbered deployment files.
const file =
  id === 1 ? "gnosis-deployment.json" : `gnosis-${id}-deployment.json`
const manifest = JSON.parse(readFileSync(join(output, file), "utf8"))
assert.equal(manifest.editionId, id)
assert.equal(manifest.chainId, gnosis.id)
const { EditionState, ParticipantStatus, PRIZE_POOL_EDITION_ABI } = (
  await loadSdk()
).sdk
const client = createPublicClient({
  chain: gnosis,
  transport: http(gnosis.rpcUrls.default.http[0], { batch: { batchSize: 10 } }),
})
assert.equal(await client.getChainId(), gnosis.id)
const utc = (s) => (s ? new Date(Number(s) * 1000).toISOString() : undefined)
const units = (n) => formatUnits(n, gnosisMock.decimals)

async function snapshot() {
  const { number: blockNumber, timestamp } = await client.getBlock()
  const read = (functionName, ...args) =>
    client.readContract({
      address: manifest.edition,
      abi: PRIZE_POOL_EDITION_ABI,
      functionName,
      args,
      blockNumber,
    })
  const balance = (address) =>
    client.readContract({
      address: manifest.token,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [address],
      blockNumber,
    })
  const [
    state,
    count,
    pool,
    paid,
    held,
    root,
    review,
    claim,
    refund,
    ...players
  ] = await Promise.all([
    read("state"),
    read("registeredCount"),
    read("pool"),
    read("totalClaimed"),
    balance(manifest.edition),
    read("merkleRoot"),
    read("disputeDeadline"),
    read("claimDeadline"),
    read("refundDeadline"),
    ...[manifest.player, ...manifest.entrants].map(async (address) => {
      const [entry, funds] = await Promise.all([
        read("entry", address),
        balance(address),
      ])
      return {
        address,
        status: entry.registeredAt
          ? ParticipantStatus[entry.status]
          : "Unregistered",
        mUSDC: units(funds),
      }
    }),
  ])
  const report = {
    editionId: id,
    state: EditionState[state],
    count: Number(count),
    pool: units(pool),
    paid: units(paid),
    held: units(held),
    root: root === zeroHash ? undefined : root,
    disputeDeadline: utc(review),
    claimDeadline: utc(claim),
    refundDeadline: utc(refund),
    players,
  }
  const done =
    state === EditionState.Ended ||
    (held === 0n &&
      [EditionState.ClaimsOpen, EditionState.RefundActive].includes(state))
  return { report, done, blockNumber, timestamp }
}

let previous
do {
  const { report, done, blockNumber, timestamp } = await snapshot()
  const data = JSON.stringify(report)
  if (data !== previous) console.log(utc(timestamp), blockNumber, report)
  if (!values.watch || done) break
  previous = data
  await delay(6500)
} while (true)
