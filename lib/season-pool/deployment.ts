import { getAddress, isAddress, type Hex } from "viem"
import { anvil, gnosis } from "viem/chains"
import { z } from "zod"

import { findUiSeason, gnosisMock } from "@/config/gnosis-season.mjs"
import { sdkVersion } from "@/config/season-sdk.mjs"

const address = z
  .string()
  .refine(isAddress)
  .transform((value) => getAddress(value))
const timestamp = z.number().int().positive().safe()
const blockHash = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/)
  .transform((value) => value as Hex)
const tokenAmount = z.string().regex(/^\d{1,78}$/)
const chainId = z.union([z.literal(anvil.id), z.literal(gnosis.id)])

export const localLeaderboard = z
  .object({
    chainId,
    edition: address,
    editionId: z.number().int().positive(),
    deploymentBlockHash: blockHash,
    snapshotBlock: z.number().int().positive().safe(),
    snapshotBlockHash: blockHash,
    poolRaw: tokenAmount,
    rows: z
      .array(
        z.object({
          rank: z.number().int().positive(),
          account: address,
          score: z.number().int().nonnegative(),
          prizeRaw: tokenAmount,
        })
      )
      .min(1),
  })
  .refine(
    ({ rows, poolRaw }) =>
      new Set(rows.map((row) => row.account)).size === rows.length &&
      rows.every(
        (row, i) => row.rank === i + 1 && (!i || row.score < rows[i - 1].score)
      ) &&
      rows.reduce((sum, row) => sum + BigInt(row.prizeRaw), 0n) <=
        BigInt(poolRaw)
  )

export const localResults = z.object({
  chainId,
  edition: address,
  editionId: z.number().int().positive(),
  deploymentBlockHash: blockHash,
  snapshotBlockHash: blockHash,
  root: blockHash,
  proofs: z.record(
    address,
    z.object({
      rank: z.number().int().positive(),
      prize: tokenAmount,
      proof: z.array(blockHash),
    })
  ),
})

// Whitelist the public fields needed by the browser. In particular do not pass
// the launcher's test accounts to the UI as connected wallets.
export const localDeployment = z.object({
  chainId: z.literal(anvil.id),
  rpcUrl: z.literal(anvil.rpcUrls.default.http[0]),
  sdkVersion: z.literal(sdkVersion),
  factory: address,
  edition: address,
  editionId: z.number().int().positive(),
  token: address,
  deploymentBlock: z.number().int().positive().safe(),
  deploymentBlockHash: blockHash,
  startsAt: timestamp,
  registrationClosesAt: timestamp,
  scoringEndsAt: timestamp,
  leaderboard: localLeaderboard.optional(),
  results: localResults.optional(),
})

export const gnosisDeployment = localDeployment.extend({
  chainId: z.literal(gnosis.id),
  rpcUrl: z.literal(gnosis.rpcUrls.default.http[0]),
  factory: z.literal(gnosisMock.factory),
  token: z.literal(gnosisMock.token),
  editionId: z
    .number()
    .int()
    .refine((id) => !!findUiSeason(id), "Unknown edition."),
})

export type LocalDeployment =
  | z.infer<typeof localDeployment>
  | z.infer<typeof gnosisDeployment>

export function matchesDeployment(
  board: z.infer<typeof localLeaderboard>,
  deployment: LocalDeployment
) {
  return (
    board.chainId === deployment.chainId &&
    board.edition === deployment.edition &&
    board.editionId === deployment.editionId &&
    board.deploymentBlockHash === deployment.deploymentBlockHash &&
    board.snapshotBlock >= deployment.deploymentBlock
  )
}

// The Gnosis proof file needs no scores or synthetic standings. The client
// still checks the published root, connected account, proof and prizeOf(rank).
export function withSeasonProofs(deployment: LocalDeployment, raw: unknown) {
  const results = localResults.safeParse(raw).data
  if (
    !results ||
    deployment.chainId !== gnosis.id ||
    results.chainId !== deployment.chainId ||
    results.edition !== deployment.edition ||
    results.editionId !== deployment.editionId ||
    results.deploymentBlockHash !== deployment.deploymentBlockHash
  )
    return deployment
  return { ...deployment, results }
}

export function withResults(
  deployment: LocalDeployment,
  files: { leaderboard?: unknown; results?: unknown }
) {
  // A stale or incomplete file should never interrupt registration or refunds.
  const board = localLeaderboard.safeParse(files.leaderboard).data
  if (!board || !matchesDeployment(board, deployment)) return deployment
  const results = localResults.safeParse(files.results).data
  const matching =
    results &&
    results.chainId === deployment.chainId &&
    results.edition === board.edition &&
    results.editionId === board.editionId &&
    results.deploymentBlockHash === board.deploymentBlockHash &&
    results.snapshotBlockHash === board.snapshotBlockHash
  return {
    ...deployment,
    leaderboard: board,
    results: matching ? results : undefined,
  }
}
