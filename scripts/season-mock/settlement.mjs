import assert from "node:assert/strict"
import { getAddress, isAddressEqual, zeroHash } from "viem"
import { anvil } from "viem/chains"

import { buildLeaderboard } from "./leaderboard.mjs"

// The operator can compute a fresh board and proofs in one pass on a live
// chain. The Anvil CLI also compares the board to its saved scoring file.
export async function prepareResults(client, manifest, board, sdk, merkle) {
  const settlement = await prepareSettlement(client, manifest, sdk, merkle)
  assert.deepEqual(
    board,
    settlement.board,
    "Saved scores do not match the active Season."
  )
  return settlement.results
}

export async function prepareSettlement(client, manifest, sdk, merkle) {
  const board = await buildLeaderboard(client, manifest, sdk)
  const edition = new sdk.PrizePoolEditionClient({
    address: manifest.edition,
    publicClient: client,
  })
  const [config, tiers] = await Promise.all([edition.config(), edition.tiers()])
  assert(isAddressEqual(config.operator, manifest.operator))
  assert.equal(config.protocolFeeBps, 0)
  assert.equal(config.bountyPrice, 0n)
  const winners = board.rows.filter((row) => BigInt(row.prizeRaw) > 0n)
  const { root, proofs } = merkle.generatePrizePoolMerkleTree(
    winners.map(({ account, rank }) => ({ address: account, rank })),
    tiers,
    BigInt(board.poolRaw)
  )
  for (const { account, rank, prizeRaw } of winners) {
    const item = proofs[getAddress(account)]
    assert.equal(item.rank, rank)
    assert.equal(item.prize, BigInt(prizeRaw))
    assert(
      merkle.verifyPrizePoolProof(root, account, rank, item.prize, item.proof)
    )
  }
  const results = {
    chainId: board.chainId,
    edition: board.edition,
    editionId: board.editionId,
    deploymentBlockHash: board.deploymentBlockHash,
    snapshotBlockHash: board.snapshotBlockHash,
    root,
    proofs: Object.fromEntries(
      Object.entries(proofs).map(([account, item]) => [
        account,
        { ...item, prize: item.prize.toString() },
      ])
    ),
  }
  return { board, results }
}

export async function publishResults(client, wallet, results, sdk) {
  assert.equal(await client.getChainId(), anvil.id)
  const edition = new sdk.PrizePoolEditionClient({
    address: results.edition,
    publicClient: client,
    walletClient: wallet,
  })
  assert.equal(await edition.merkleRoot(), zeroHash)
  const tx = await edition.publishRoot(results.root)
  assert.equal((await tx.wait()).status, 1)
  assert.equal(await edition.merkleRoot(), results.root)
  assert.equal(await edition.state(), sdk.EditionState.DisputeWindow)
  return tx.hash
}

export async function openClaims(client, results, sdk) {
  assert.equal(await client.getChainId(), anvil.id)
  const edition = new sdk.PrizePoolEditionClient({
    address: results.edition,
    publicClient: client,
  })
  assert.equal(await edition.merkleRoot(), results.root)
  if ((await edition.state()) === sdk.EditionState.DisputeWindow) {
    assert.equal(await edition.disputed(), false)
    await client.setNextBlockTimestamp({
      timestamp: (await edition.disputeDeadline()) + 1n,
    })
    await client.mine({ blocks: 1 })
  }
  assert.equal(await edition.state(), sdk.EditionState.ClaimsOpen)
}
