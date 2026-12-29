import { EditionState, ParticipantStatus } from "local-season-sdk"
import { zeroAddress, zeroHash } from "viem"
import { gnosis } from "viem/chains"
import { expect, test, vi } from "vitest"

import {
  currentSeason,
  findSeason,
  gnosisMock,
  seasonList,
  seasons,
} from "@/config/gnosis-season.mjs"
import { editions } from "@/config/gnosis-settings.mjs"
import { readSeasonPool, sendSeasonAction } from "@/lib/season-pool/client"
import { gnosisDeployment, withResults } from "@/lib/season-pool/deployment"
import { exitAction, seasonCancellation } from "@/lib/season-pool/entry"
import { discoverGnosisSeason } from "@/lib/season-pool/gnosis"

import { gnosisConfig } from "./gnosis-config.mjs"

// Deliberately non-consecutive IDs and different prices, scoring and payouts.
vi.mock("@/config/gnosis-settings.mjs", async (original) => ({
  ...(await original()),
  editions: [
    {
      editionId: 19,
      ticket: "1",
      minParticipants: 2,
      tiers: [{ winners: 2, bps: 5000 }],
      schedule: {
        early: 300,
        late: 240,
        scoring: 0,
        publication: 180,
        dispute: 180,
        claim: 600,
      },
    },
    {
      editionId: 7,
      ticket: "0.25",
      minParticipants: 3,
      tiers: [
        { winners: 1, bps: 5000 },
        { winners: 2, bps: 2500 },
      ],
      schedule: {
        early: 120,
        late: 60,
        scoring: 3600,
        publication: 120,
        dispute: 60,
        claim: 300,
      },
    },
  ],
}))

// Exercise the UI's chain-100 checks entirely offline. No signer or live RPC.
const edition = "0x1111111111111111111111111111111111111111"
const account = "0x2222222222222222222222222222222222222222"
const hash = "0x" + "ab".repeat(32)
const block = gnosisMock.factoryBlock + 1n
function fixture(rules = currentSeason) {
  const config = gnosisConfig(
    { token: gnosisMock.token, owner: account },
    1000n,
    rules
  )
  const values = {
    editionImplementation: gnosisMock.implementation,
    editions: edition,
    decimals: 6,
    totalSupply: 100_000_000n,
    config,
    state: EditionState.Scheduled,
    registeredCount: 0n,
    pool: 0n,
    snapshotBalance: 0n,
    totalClaimed: 0n,
    tiers: structuredClone(rules.tiers),
    cancelOpen: false,
    merkleRoot: zeroHash,
    disputeDeadline: 0n,
    claimDeadline: 0n,
    refundDeadline: 0n,
    entry: { registeredAt: 0n, status: ParticipantStatus.Registered },
    balanceOf: 100_000_000n,
    allowance: 0n,
  }
  const client = {
    getChainId: async () => 100,
    getBlock: async () => ({
      number: block,
      hash,
      timestamp: values.state === EditionState.Scheduled ? 999n : 1050n,
    }),
    getLogs: vi.fn(async () => [{ blockNumber: block, blockHash: hash }]),
    readContract: async ({ functionName }) => values[functionName],
    getBalance: async () => 1n,
  }
  return { client, values }
}

test("only configured IDs are selectable, with the first edition as default", () => {
  expect(findSeason(null)).toBe(currentSeason)
  expect(findSeason("7")).toBe(seasons[1])
  for (const invalid of ["", "07", "7.0", "17", "../7"])
    expect(findSeason(invalid)).toBeUndefined()
})

test("invalid schedules, duplicate ids, fees and payouts are rejected", () => {
  const first = editions[0]
  expect(seasonList.safeParse([first, first]).success).toBe(false)
  for (const patch of [
    { editionId: 0 },
    { ticket: "-1" },
    { ticket: "0.0000001" },
    { ticket: "0" },
    { minParticipants: 1 },
    { tiers: [{ winners: 2, bps: 4999 }] },
    { schedule: { ...first.schedule, publication: 0 } },
    { schedule: { ...first.schedule, dispute: 59 } },
    { schedule: { ...first.schedule, claim: 179 } },
    { schedule: { ...first.schedule, scoring: -1 } },
  ])
    expect(seasonList.safeParse([{ ...first, ...patch }]).success).toBe(false)
})

test("reject mismatched prizes, deadlines or scoring before wallet actions", async () => {
  const { client, values } = fixture()
  const deployment = await discoverGnosisSeason(client)
  await expect(
    readSeasonPool(client, { ...deployment, scoringEndsAt: 1541 }, account)
  ).rejects.toThrow(/schedule/)
  values.config.claimWindow++
  await expect(readSeasonPool(client, deployment, account)).rejects.toThrow(
    /schedule/
  )
  values.config.claimWindow--
  values.tiers[0].bps--
  await expect(readSeasonPool(client, deployment, account)).rejects.toThrow(
    /prizes/
  )
})

test("zero entries show a cancelled Season without a refund prompt, even after expiry", async () => {
  const { client, values } = fixture()
  const deployment = await discoverGnosisSeason(client)
  values.refundDeadline = 1720n
  for (const state of [EditionState.RefundActive, EditionState.Ended]) {
    values.state = state
    for (const address of [undefined, account]) {
      const pool = await readSeasonPool(client, deployment, address)
      expect(seasonCancellation(pool)).toEqual({
        reason: "0 of 2 required entries.",
        message: "No one registered. No entry fees to refund.",
      })
      expect(exitAction(pool)).toEqual({
        type: "cancel",
        label: "Cancel registration",
        enabled: false,
      })
    }
  }
  values.refundDeadline = 0n
  expect(
    seasonCancellation(await readSeasonPool(client, deployment, account))
  ).toBeNull()
})

test("the previous refund edition stays accessible while a new season runs", async () => {
  const { client, values } = fixture(seasons[1])
  values.state = EditionState.RefundActive
  values.registeredCount = 1n
  values.refundDeadline = 2140n
  values.entry.registeredAt = 1001n
  const previous = await discoverGnosisSeason(client, seasons[1].editionId)
  expect(previous.editionId).toBe(7)
  expect(previous.scoringEndsAt).toBe(4780)
  expect(values.config.rootDeadline).toBe(4900n)
  expect((await readSeasonPool(client, previous, account)).price).toBe(250000n)
  expect(
    (await readSeasonPool(client, previous, account)).wallet.canRefund
  ).toBe(true)
  expect(exitAction(await readSeasonPool(client, previous, account))).toEqual({
    type: "refund",
    label: "Claim refund",
    enabled: true,
  })
  values.entry.status = ParticipantStatus.Refunded
  expect(exitAction(await readSeasonPool(client, previous, account))).toBeNull()
  await expect(discoverGnosisSeason(client, 1)).rejects.toThrow(/Unknown/)
})

test("Gnosis waits for the configured edition and refuses an unrelated factory implementation", async () => {
  const { client, values } = fixture()
  values.editions = zeroAddress
  expect(await discoverGnosisSeason(client)).toBeNull()
  expect(client.getLogs).not.toHaveBeenCalled()
  values.editionImplementation = zeroAddress
  await expect(discoverGnosisSeason(client)).rejects.toThrow(/contracts/)
})

test("Gnosis discovers the creation block, pins the token and gates scheduled entry", async () => {
  const { client, values } = fixture()
  const deployment = await discoverGnosisSeason(client)
  expect(deployment).toMatchObject({
    chainId: 100,
    edition,
    token: gnosisMock.token,
    deploymentBlockHash: hash,
    scoringEndsAt: 1540,
  })
  expect(client.getLogs).toHaveBeenCalledWith(
    expect.objectContaining({
      address: gnosisMock.factory,
      args: {
        editionId: currentSeason.editionId,
        edition,
        asset: gnosisMock.token,
      },
    })
  )
  for (const override of [
    { token: account },
    { factory: account },
    { chainId: 31337 },
    { editionId: 1 },
  ]) {
    expect(
      gnosisDeployment.safeParse({ ...deployment, ...override }).success
    ).toBe(false)
  }
  expect(
    (await readSeasonPool(client, deployment, account)).wallet.canEnter
  ).toBe(false)
  values.state = EditionState.Registering
  expect(
    (await readSeasonPool(client, deployment, account)).wallet.canEnter
  ).toBe(true)
  const wallet = {
    account: { address: account },
    chain: gnosis,
    getChainId: async () => 1,
    writeContract: vi.fn(),
  }
  await expect(
    sendSeasonAction(client, wallet, deployment, account, { type: "approve" })
  ).rejects.toThrow(/Gnosis/)
  expect(wallet.writeContract).not.toHaveBeenCalled()
  values.config.ticketPrice *= 2n
  await expect(readSeasonPool(client, deployment, account)).rejects.toThrow(
    /fees/
  )
})

test("only attach proofs for the same Gnosis edition and snapshot", async () => {
  const { client } = fixture()
  const deployment = await discoverGnosisSeason(client)
  const identity = {
    chainId: 100,
    editionId: currentSeason.editionId,
    edition,
    deploymentBlockHash: hash,
    snapshotBlockHash: hash,
  }
  const leaderboard = {
    ...identity,
    snapshotBlock: Number(block),
    poolRaw: "1",
    rows: [{ account, score: 10, rank: 1, prizeRaw: "1" }],
  }
  const results = {
    ...identity,
    root: hash,
    proofs: { [account]: { rank: 1, prize: "1", proof: [] } },
  }
  expect(withResults(deployment, { leaderboard, results }).results).toEqual(
    results
  )
  expect(
    withResults(deployment, {
      leaderboard: { ...leaderboard, chainId: 31337 },
      results,
    }).leaderboard
  ).toBeUndefined()
  for (const override of [
    { chainId: 31337 },
    { snapshotBlockHash: zeroHash },
    { edition: account },
  ]) {
    expect(
      withResults(deployment, {
        leaderboard,
        results: { ...results, ...override },
      }).results
    ).toBeUndefined()
  }
})
