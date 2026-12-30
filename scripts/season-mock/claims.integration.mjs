import * as merkle from "local-season-merkle"
import * as sdk from "local-season-sdk"
import { createWalletClient, http, zeroHash } from "viem"
import { anvil } from "viem/chains"
import { beforeAll, expect, test, vi } from "vitest"

import { readSeasonPool, sendSeasonAction } from "@/lib/season-pool/client"
import { localDeployment } from "@/lib/season-pool/deployment"

import { withAnvil } from "./anvil.mjs"
import { loadArtifacts } from "./artifacts.mjs"
import { acceleratedArtifacts, fastSchedule } from "./fast.mjs"
import { buildLeaderboard } from "./leaderboard.mjs"
import { seasonSettings, seedSeason, usdc } from "./season.mjs"
import { openClaims, prepareResults, publishResults } from "./settlement.mjs"

const fast = process.env.SEASON_MOCK_FAST === "1"
const settings = seasonSettings({ sponsor: "0", prizes: "1:5000,2:2500" })
let artifacts

beforeAll(async () => {
  const release = await loadArtifacts()
  artifacts = fast ? acceleratedArtifacts(release) : release
}, 120_000)

test("full Season from registration and cancellation through all three payouts", async () => {
  await withAnvil({}, async (client, rpcUrl) => {
    const { manifest, checkPool, balance, readPool } = await seedSeason(
      client,
      artifacts,
      {
        ...settings,
        ...(fast && fastSchedule),
        player: fast ? process.env.SEASON_MOCK_PLAYER : undefined,
      }
    )
    const { player, operator, entrants } = manifest
    if (fast && process.env.SEASON_MOCK_PLAYER) {
      // Only the disposable Anvil instance can act for this address.
      await client.impersonateAccount({ address: player })
    }
    expect(await balance(player)).toBe(100n * usdc)
    const advance = async (time) => {
      await client.setNextBlockTimestamp({ timestamp: BigInt(time) })
      await client.mine({ blocks: 1 })
    }
    // The browser schema requires the interactive URL. Both clients use the test port.
    const initial = localDeployment.parse({
      ...manifest,
      rpcUrl: anvil.rpcUrls.default.http[0],
    })
    const wallet = (account) =>
      createWalletClient({ chain: anvil, account, transport: http(rpcUrl) })
    const send = (type) =>
      sendSeasonAction(client, wallet(player), initial, player, { type })

    await send("approve")
    await send("register")
    await checkPool(20)
    expect(await balance(player)).toBe(99n * usdc)
    await send("cancel")
    await checkPool(19)
    expect(await balance(player)).toBe(100n * usdc)
    await advance(manifest.startsAt)
    await send("approve")
    await send("register")
    await expect(send("cancel")).rejects.toThrow(/unavailable/)
    await advance(manifest.registrationClosesAt)
    expect((await readSeasonPool(client, initial)).state).toBe(
      "RegistrationClosed"
    )
    await checkPool(20)
    expect(await balance(player)).toBe(99n * usdc)
    console.log(
      "Registration closed with 20 entries after a refund and late re-entry."
    )

    if (manifest.scoringEndsAt > manifest.registrationClosesAt) {
      await advance(manifest.scoringEndsAt)
    }
    const leaderboard = await buildLeaderboard(client, manifest, sdk)
    expect(leaderboard.rows).toHaveLength(20)
    const results = await prepareResults(
      client,
      manifest,
      leaderboard,
      sdk,
      merkle
    )
    expect(Object.keys(results.proofs)).toHaveLength(3)
    const deployment = localDeployment.parse({
      ...initial,
      leaderboard,
      results,
    })
    const claim = (account, data = deployment) =>
      sendSeasonAction(client, wallet(account), data, account, {
        type: "claim",
      })
    const read = (account) => readSeasonPool(client, deployment, account)
    if (fast) {
      // Stress the final permitted publication block, six minutes after opening.
      await client.setNextBlockTimestamp({
        timestamp: BigInt(manifest.rootDeadline),
      })
    }
    await publishResults(client, wallet(operator), results, sdk)
    const { registrationOpensAt, disputeWindow, claimWindow } = await readPool(
      "config"
    )
    const disputeEnd = await readPool("disputeDeadline")
    const claimEnd = await readPool("claimDeadline")
    if (fast) {
      expect(BigInt(manifest.startsAt) - registrationOpensAt).toBe(180n)
      expect(BigInt(manifest.registrationClosesAt) - registrationOpensAt).toBe(
        300n
      )
      expect(disputeWindow).toBe(60)
      expect(claimWindow).toBe(180)
      expect(disputeEnd - registrationOpensAt).toBe(420n)
      expect(claimEnd - registrationOpensAt).toBe(600n)
    }
    await advance(disputeEnd)
    expect((await read(player)).state).toBe("DisputeWindow")
    await expect(claim(player)).rejects.toThrow(/unavailable/)
    await openClaims(client, results, sdk)
    console.log(
      "Ranked 20 wallets, published the Merkle root and advanced past dispute review."
    )
    const reads = vi.spyOn(client, "readContract")
    const prizeReads = () =>
      reads.mock.calls.filter(([args]) => args.functionName === "prizeOf")
        .length
    const poll = (data = deployment, address = player) =>
      readSeasonPool(client, data, address, "poll")
    expect((await poll()).wallet.award.prize).toBe("10000000")
    expect((await poll(structuredClone(deployment))).wallet.claimsOpen).toBe(
      true
    )
    expect(prizeReads()).toBe(1)
    expect((await read(player)).wallet.award.prize).toBe("10000000")
    expect(prizeReads()).toBe(2)
    const wrong = structuredClone(deployment)
    wrong.results.proofs[player].proof[0] = zeroHash
    expect((await poll(wrong)).wallet.claimsOpen).toBe(false)
    const stale = structuredClone(deployment)
    stale.results.snapshotBlockHash = zeroHash
    expect((await poll(stale)).wallet.claimsOpen).toBe(false)
    expect((await poll(deployment, entrants[0])).wallet.award.prize).toBe(
      "5000000"
    )
    expect(prizeReads()).toBe(3)
    reads.mockRestore()
    await expect(claim(player, wrong)).rejects.toThrow(/unavailable/)
    await expect(claim(entrants[2])).rejects.toThrow(/unavailable/)
    for (const account of [entrants[0], player, entrants[1]]) {
      const before = await balance(account)
      await claim(account)
      expect(await balance(account)).toBe(
        before + (account === player ? 10n : 5n) * usdc
      )
      expect((await read(account)).wallet.status).toBe("Claimed")
      expect((await poll(deployment, account)).wallet.claimsOpen).toBe(false)
      await expect(claim(account)).rejects.toThrow(/unavailable/)
    }
    expect((await read(player)).totalClaimed).toBe(20n * usdc)
    expect(await balance(manifest.edition)).toBe(0n)
    expect(await balance(player)).toBe(109n * usdc)
    await advance(claimEnd)
    expect((await read(player)).state).toBe("ClaimsOpen")
    await advance(claimEnd + 1n)
    expect((await read(player)).state).toBe("Ended")
    console.log(
      `Verified payouts of 10, 5 and 5 mUSDC. ${player} holds 109 mUSDC. Pool balance is zero.`
    )
  })
})

if (fast) {
  test("accelerated edition rejects shorter windows and refunds a missed publication", async () => {
    await withAnvil({}, async (client) => {
      const { manifest, readPool, writePool, balance } = await seedSeason(
        client,
        artifacts,
        {
          ...settings,
          ...fastSchedule,
          seedCount: 5,
        }
      )
      const config = await readPool("config")
      const { operator, factory, entrants, rootDeadline } = manifest
      const invalidWindow = artifacts.edition.abi.find(
        (item) => item.name === "InvalidWindow"
      )
      for (const override of [{ disputeWindow: 59 }, { claimWindow: 179 }]) {
        await expect(
          client.simulateContract({
            address: factory,
            abi: [...artifacts.factory.abi, invalidWindow],
            functionName: "createEdition",
            account: operator,
            args: [{ ...config, editionId: 2, ...override }, settings.tiers],
          })
        ).rejects.toThrow(/InvalidWindow/)
      }
      await client.setNextBlockTimestamp({
        timestamp: BigInt(rootDeadline) + 1n,
      })
      await client.mine({ blocks: 1 })
      expect(await readPool("state")).toBe(sdk.EditionState.RefundActive)
      const end = await readPool("refundDeadline")
      expect(end).toBe(BigInt(rootDeadline) + 180n)
      for (const account of entrants) {
        await writePool(account, "refund", account)
        expect(await balance(account)).toBe(100n * usdc)
      }
      expect(await balance(manifest.edition)).toBe(0n)
      await client.setNextBlockTimestamp({ timestamp: end + 1n })
      await client.mine({ blocks: 1 })
      expect(await readPool("state")).toBe(sdk.EditionState.Ended)
    })
  })
}

if (fast) {
  test("four players cancel, rejoin and claim 40/30/20/10 within ten minutes", async () => {
    const { scoreEdition, gnosisConfig } = await import("./gnosis-config.mjs")
    const { seasonList } = await import("../../config/gnosis-season.mjs")
    const [rules] = seasonList.parse([
      {
        editionId: 41,
        ticket: "1",
        minParticipants: 4,
        tiers: [4000, 3000, 2000, 1000].map((bps) => ({ winners: 1, bps })),
        schedule: {
          early: 300,
          late: 240,
          scoring: 120,
          publication: 180,
          dispute: 180,
          claim: 600,
        },
      },
    ])
    const { editionId, tiers: gnosisTiers } = rules
    await withAnvil({}, async (client, rpcUrl) => {
      const { manifest } = await seedSeason(client, artifacts, {
        ...settings,
        ...fastSchedule,
        seedCount: 0,
      })
      const { player, operator, factory, token } = manifest
      const entrants = (await client.getAddresses()).slice(4, 7)
      const players = [player, ...entrants]
      const wallet = (account) =>
        createWalletClient({ chain: anvil, account, transport: http(rpcUrl) })
      const advance = async (timestamp) => {
        await client.setNextBlockTimestamp({ timestamp })
        await client.mine({ blocks: 1 })
      }
      const write = async (address, abi, functionName, args, account) => {
        const hash = await client.writeContract({
          address,
          abi,
          functionName,
          args,
          account,
        })
        const receipt = await client.waitForTransactionReceipt({ hash })
        expect(receipt.status).toBe("success")
        return receipt
      }
      for (const recipient of entrants)
        await write(
          token,
          artifacts.token.abi,
          "transfer",
          [recipient, usdc],
          player
        )
      const config = gnosisConfig(
        { token, owner: operator },
        (await client.getBlock()).timestamp,
        rules
      )
      expect(config.editionId).toBe(editionId)
      expect(config.minParticipants).toBe(4)
      expect(config.cancelDeadline - config.registrationOpensAt).toBe(300n)
      expect(config.registrationClosesAt - config.cancelDeadline).toBe(240n)
      expect(config.rootDeadline - config.registrationClosesAt).toBe(300n)
      expect(config.disputeWindow).toBe(180)
      expect(config.claimWindow).toBe(600)
      const created = await write(
        factory,
        artifacts.factory.abi,
        "createEdition",
        [config, gnosisTiers],
        operator
      )
      const edition = await client.readContract({
        address: factory,
        abi: artifacts.factory.abi,
        functionName: "editions",
        args: [config.editionId],
      })
      expect(
        await client.readContract({
          address: edition,
          abi: artifacts.edition.abi,
          functionName: "config",
        })
      ).toEqual(config)
      const launch = {
        ...manifest,
        editionId: config.editionId,
        edition,
        entrants,
        deploymentBlock: Number(created.blockNumber),
        deploymentBlockHash: created.blockHash,
        startsAt: Number(config.startsAt),
        registrationClosesAt: Number(config.registrationClosesAt),
        scoringEndsAt:
          Number(config.registrationClosesAt) + rules.schedule.scoring,
        rpcUrl: anvil.rpcUrls.default.http[0],
      }
      let deployment = localDeployment.parse(launch)
      const send = (a, type) =>
        sendSeasonAction(client, wallet(a), deployment, a, { type })
      for (const a of players) {
        await send(a, "approve")
        await send(a, "register")
      }
      await send(player, "cancel")
      const snapshot = await client.snapshot()
      await advance(config.registrationClosesAt)
      const underfilled = await readSeasonPool(client, deployment, entrants[0])
      expect(underfilled.count).toBe(3)
      expect(underfilled.state).toBe("RefundActive")
      expect(underfilled.refundDeadline).toBe(
        config.registrationClosesAt + 600n
      )
      for (const a of entrants) {
        await send(a, "refund")
        expect(
          (await readSeasonPool(client, deployment, a)).wallet.balance
        ).toBe(usdc)
      }
      await client.revert({ id: snapshot })
      await advance(config.startsAt)
      await send(player, "approve")
      await send(player, "register")
      await advance(config.registrationClosesAt)
      await expect(
        scoreEdition(client, launch, sdk, merkle, rules)
      ).rejects.toThrow(/Scoring is still open/)
      await advance(BigInt(launch.scoringEndsAt))
      const { board, results } = await scoreEdition(
        client,
        launch,
        sdk,
        merkle,
        rules
      )
      expect(board.rows.map((r) => r.account)).toEqual(players)
      expect(board.rows.map((r) => r.prizeRaw)).toEqual([
        "1600000",
        "1200000",
        "800000",
        "400000",
      ])
      deployment = localDeployment.parse({
        ...launch,
        leaderboard: board,
        results,
      })
      await write(
        edition,
        artifacts.edition.abi,
        "publishRoot",
        [results.root, zeroHash],
        operator
      )
      await openClaims(client, results, sdk)
      const pool = await readSeasonPool(client, deployment, player)
      expect(pool.claimDeadline - pool.disputeDeadline).toBe(600n)
      const expected = [97_600_000n, 1_200_000n, 800_000n, 400_000n]
      for (const [index, a] of players.entries()) {
        if (index === 3) await advance(pool.claimDeadline - 10n)
        await send(a, "claim")
        const paid = await readSeasonPool(client, deployment, a)
        expect(paid.wallet.balance).toBe(expected[index])
        expect(paid.wallet.status).toBe("Claimed")
        await expect(send(a, "claim")).rejects.toThrow(/unavailable/)
      }
      expect((await readSeasonPool(client, deployment)).totalClaimed).toBe(
        4n * usdc
      )
      await advance(pool.claimDeadline + 1n)
      expect((await readSeasonPool(client, deployment)).state).toBe("Ended")
    })
  })
}
