import * as sdk from "local-season-sdk"
import { zeroHash } from "viem"
import { anvil } from "viem/chains"
import { expect, test } from "vitest"

import {
  localDeployment,
  localLeaderboard,
  matchesDeployment,
} from "@/lib/season-pool/deployment"

import { withAnvil } from "./anvil.mjs"
import { loadArtifacts } from "./artifacts.mjs"
import { buildLeaderboard } from "./leaderboard.mjs"
import { seasonSettings, seedSeason, usdc } from "./season.mjs"

test("mock results follow the final roster, public prize estimates and scoring cutoff", async () => {
  const artifacts = await loadArtifacts()
  await withAnvil({}, async (client) => {
    const settings = seasonSettings({ sponsor: "0", prizes: "1:5000,2:2500" })
    const season = await seedSeason(client, artifacts, settings)
    const { manifest, register, writePool, readPool } = season
    const { player, entrants, scoringEndsAt } = manifest
    const score = () => buildLeaderboard(client, manifest, sdk)
    const advance = async (time) => {
      await client.setNextBlockTimestamp({ timestamp: BigInt(time) })
      await client.mine({ blocks: 1 })
    }
    const other = await seedSeason(client, artifacts, {
      ...settings,
      seedCount: 6,
    })
    await other.writePool(other.manifest.entrants[0], "cancelRegistration")
    await register(player)
    await writePool(player, "cancelRegistration")
    await advance(manifest.startsAt)
    await register(player)
    await advance(scoringEndsAt - 1)
    await expect(score()).rejects.toThrow(/still open/)
    await advance(scoringEndsAt)
    const board = localLeaderboard.parse(await score())
    const deployment = localDeployment.parse({
      ...manifest,
      rpcUrl: anvil.rpcUrls.default.http[0],
    })
    expect(matchesDeployment(board, deployment)).toBe(true)
    expect(
      matchesDeployment(board, { ...deployment, deploymentBlockHash: zeroHash })
    ).toBe(false)
    expect(board.rows).toHaveLength(20)
    expect(board.poolRaw).toBe(String(20n * usdc))
    expect(board.rows.slice(0, 3)).toEqual([
      { rank: 1, account: player, score: 1250, prizeRaw: String(10n * usdc) },
      {
        rank: 2,
        account: entrants[0],
        score: 1100,
        prizeRaw: String(5n * usdc),
      },
      {
        rank: 3,
        account: entrants[1],
        score: 950,
        prizeRaw: String(5n * usdc),
      },
    ])
    expect(board.rows.slice(3).every((row) => row.prizeRaw === "0")).toBe(true)
    expect(await readPool("merkleRoot")).toBe(zeroHash)
    await advance(other.manifest.scoringEndsAt + 10)
    expect(await score()).toEqual(board)
    const reduced = await buildLeaderboard(client, other.manifest, sdk)
    expect(reduced.rows.map((row) => row.account)).not.toContain(player)
    expect(reduced.rows.map((row) => row.account)).not.toContain(
      other.manifest.entrants[0]
    )
    expect(reduced.rows).toHaveLength(5)
    expect(reduced.rows[0].prizeRaw).toBe("2500000")
    await advance(manifest.rootDeadline + 1)
    await expect(score()).rejects.toThrow(/deadline passed/)
  })
})
