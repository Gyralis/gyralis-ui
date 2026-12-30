import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import { parseArgs } from "node:util"
import {
  createPublicClient,
  erc20Abi,
  formatUnits,
  http,
  parseAbi,
  zeroAddress,
  zeroHash,
} from "viem"
import { gnosis } from "viem/chains"

import { gnosisMock, uiSeason } from "../../config/gnosis-season.mjs"
import { loadSdk, output } from "./artifacts.mjs"

const { values, positionals } = parseArgs({
  options: { watch: { type: "boolean" } },
  allowPositionals: true,
})
const id = Number(positionals[0] ?? uiSeason.editionId)
assert(
  positionals.length <= 1 && Number.isSafeInteger(id) && id > 0,
  "Usage: pnpm season:gnosis:status [edition] [--watch]"
)
// The first rehearsal predates the numbered deployment files.
const file =
  id === 1 ? "gnosis-deployment.json" : `gnosis-${id}-deployment.json`
const record = existsSync(join(output, file))
  ? JSON.parse(readFileSync(join(output, file), "utf8"))
  : null
const factoryAbi = parseAbi([
  "function editions(uint32) view returns (address)",
])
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
  const edition = await client.readContract({
    address: gnosisMock.factory,
    abi: factoryAbi,
    functionName: "editions",
    args: [id],
    blockNumber,
  })
  if (edition === zeroAddress)
    return {
      report: { editionId: id, state: "Awaiting launch" },
      done: false,
      blockNumber,
      timestamp,
    }
  const wallets =
    record &&
    record.chainId === gnosis.id &&
    record.editionId === id &&
    record.edition.toLowerCase() === edition.toLowerCase()
      ? [record.player, ...record.entrants]
      : []
  const read = (functionName, ...args) =>
    client.readContract({
      address: edition,
      abi: PRIZE_POOL_EDITION_ABI,
      functionName,
      args,
      blockNumber,
    })
  const balance = (address) =>
    client.readContract({
      address: gnosisMock.token,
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
    balance(edition),
    read("merkleRoot"),
    read("disputeDeadline"),
    read("claimDeadline"),
    read("refundDeadline"),
    ...wallets.map(async (address) => {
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
