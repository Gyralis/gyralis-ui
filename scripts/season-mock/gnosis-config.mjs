import assert from "node:assert/strict"
import { getAddress, isAddressEqual, zeroAddress } from "viem"

import { currentSeason, seasonTimeline } from "../../config/gnosis-season.mjs"
import { prepareSettlement } from "./settlement.mjs"

// These roles share a single operator only for the short mock-token rehearsal.
export function gnosisConfig({ token, owner }, opensAt, rules = currentSeason) {
  const { editionId, ticketPrice, minParticipants, schedule } = rules
  const { startsAt, registrationClosesAt, rootDeadline } = seasonTimeline(
    opensAt,
    rules
  )
  return {
    asset: getAddress(token),
    editionId,
    ticketPrice,
    minParticipants,
    registrationOpensAt: opensAt,
    startsAt,
    cancelDeadline: startsAt,
    registrationClosesAt,
    rootDeadline,
    disputeWindow: schedule.dispute,
    claimWindow: schedule.claim,
    operator: getAddress(owner),
    guardian: getAddress(owner),
    treasury: getAddress(owner),
    streakRegistry: zeroAddress,
    cancelFeeBps: 0,
    protocolFeeBps: 0,
    bountyPrice: 0n,
  }
}

export async function scoreEdition(
  client,
  manifest,
  sdk,
  merkle,
  rules = currentSeason
) {
  const { board, results } = await prepareSettlement(
    client,
    manifest,
    sdk,
    merkle
  )
  // Include every registered wallet, even if someone transferred their mUSDC.
  assert.equal(manifest.editionId, rules.editionId)
  assert(board.rows.length >= rules.minParticipants)
  for (const [index, player] of [
    manifest.player,
    ...manifest.entrants,
  ].entries()) {
    const rank = board.rows.findIndex((row) =>
      isAddressEqual(row.account, player)
    )
    if (rank !== -1) assert(rank <= index, "Unexpected mock ranking")
  }
  const sum = Object.values(results.proofs).reduce(
    (total, proof) => total + BigInt(proof.prize),
    0n
  )
  // The contract rounds each rank down independently in token base units.
  const places = rules.tiers.reduce((n, tier) => n + tier.winners, 0)
  assert.equal(Object.keys(results.proofs).length, places)
  const remainder = BigInt(board.poolRaw) - sum
  assert(
    remainder >= 0n && remainder < BigInt(places),
    "Unexpected prize total"
  )
  return { board, results }
}
