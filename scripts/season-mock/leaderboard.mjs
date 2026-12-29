import assert from "node:assert/strict"
import { getAddress, isAddressEqual, zeroHash } from "viem"
import { anvil, gnosis } from "viem/chains"

// Always score the same block, even if the command is repeated much later.
async function scoringBlock(client, from, latest, endsAt) {
  assert(latest.timestamp >= endsAt, "Scoring is still open.")
  let low = from
  let high = latest.number
  while (low < high) {
    const middle = (low + high) / 2n
    const block = await client.getBlock({ blockNumber: middle })
    if (block.timestamp < endsAt) low = middle + 1n
    else high = middle
  }
  return client.getBlock({ blockNumber: low })
}

function mockScores(accounts, manifest) {
  // Rank active test wallets in configured order, then any other entrants
  // deterministically. Keep scores unique and nonnegative for large rosters.
  const remaining = new Set(accounts)
  const ordered = [manifest.player, ...manifest.entrants]
    .map((a) => getAddress(a))
    .filter((a) => remaining.delete(a))
  const base = Math.max(900, accounts.size)
  return [...ordered, ...[...remaining].sort()].map((account, i) => ({
    account,
    score: base + ([350, 200, 50][i] ?? 3 - i),
  }))
}

export async function buildLeaderboard(client, manifest, sdk) {
  const { edition, deploymentBlockHash, editionId } = manifest
  const fromBlock = BigInt(manifest.deploymentBlock)
  const [chainId, created, latest] = await Promise.all([
    client.getChainId(),
    client.getBlock({ blockNumber: fromBlock }),
    client.getBlock(),
  ])
  assert([anvil.id, gnosis.id].includes(chainId))
  assert.equal(chainId, manifest.chainId)
  assert.equal(created.hash, deploymentBlockHash, "Season deployment changed.")
  const current = new sdk.PrizePoolEditionClient({
    address: edition,
    publicClient: client,
  })
  const config = await current.config()
  assert.equal(config.editionId, editionId)
  assert(isAddressEqual(config.asset, manifest.token))
  assert.equal(
    config.registrationClosesAt,
    BigInt(manifest.registrationClosesAt)
  )
  const endsAt = BigInt(manifest.scoringEndsAt)
  assert(endsAt >= config.registrationClosesAt, "Invalid scoring schedule.")
  assert(
    latest.timestamp <= config.rootDeadline,
    "Publication deadline passed."
  )
  const [block, state, root] = await Promise.all([
    scoringBlock(client, fromBlock, latest, endsAt),
    current.state(),
    current.merkleRoot(),
  ])
  assert.equal(
    state,
    sdk.EditionState.RegistrationClosed,
    "Season is not awaiting results."
  )
  assert.equal(root, zeroHash, "Results already published.")

  const pool = new sdk.PrizePoolEditionClient({
    address: edition,
    publicClient: {
      readContract: (args) =>
        client.readContract({ ...args, blockNumber: block.number }),
    },
  })
  const events = sdk.PRIZE_POOL_EDITION_ABI.filter(
    (item) =>
      item.type === "event" &&
      ["Registered", "RegistrationCancelled"].includes(item.name)
  )
  const [logs, count, balance] = await Promise.all([
    client.getLogs({
      address: edition,
      events,
      fromBlock,
      toBlock: block.number,
      strict: true,
    }),
    pool.registeredCount(),
    pool.pool(),
  ])
  const active = new Set()
  for (const log of logs) {
    const account = getAddress(log.args.account)
    if (log.eventName === "Registered") active.add(account)
    else active.delete(account)
  }
  assert.equal(
    BigInt(active.size),
    count,
    "Event roster differs from registeredCount()."
  )
  const rows = await Promise.all(
    mockScores(active, manifest).map(async ({ account, score }, i) => {
      const rank = i + 1
      const [entry, prize] = await Promise.all([
        pool.entry(account),
        pool.prizeOf(rank),
      ])
      assert(
        entry.registeredAt > 0n &&
          entry.status === sdk.ParticipantStatus.Registered,
        `Inactive wallet at rank ${rank}.`
      )
      return { rank, account, score, prizeRaw: prize.toString() }
    })
  )
  assert(
    rows.reduce((sum, row) => sum + BigInt(row.prizeRaw), 0n) <= balance,
    "Projected prizes exceed the pool."
  )
  return {
    chainId,
    edition: getAddress(edition),
    editionId,
    deploymentBlockHash,
    snapshotBlock: Number(block.number),
    snapshotBlockHash: block.hash,
    poolRaw: balance.toString(),
    rows,
  }
}
