import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { NextResponse } from "next/server"
import { createPublicClient, http } from "viem"
import { gnosis } from "viem/chains"

import { findSeason } from "@/config/gnosis-season.mjs"
import { gnosisSeasonEnabled, localSeasonEnabled } from "@/config/local-season"
import { localDeployment, withResults } from "@/lib/season-pool/deployment"
import { discoverGnosisSeason } from "@/lib/season-pool/gnosis"

export const dynamic = "force-dynamic"

const client = createPublicClient({
  chain: gnosis,
  transport: http(gnosis.rpcUrls.default.http[0], {
    batch: true,
    retryCount: 1,
    timeout: 6000,
    fetchOptions: { cache: "no-store" },
  }),
})

// Cache only the immutable identity. The browser checks the creation block
// and registered clone on every refresh, including before each signature.
const discovered = new Map<
  number,
  NonNullable<Awaited<ReturnType<typeof discoverGnosisSeason>>>
>()
async function deploymentForGnosis(editionId: number) {
  const cached = discovered.get(editionId)
  if (cached) {
    const block = await client.getBlock({
      blockNumber: BigInt(cached.deploymentBlock),
    })
    if (block.hash === cached.deploymentBlockHash) return cached
    discovered.delete(editionId)
  }
  const result = await discoverGnosisSeason(client, editionId)
  if (result) discovered.set(editionId, result)
  return result
}

async function file(name: string): Promise<unknown> {
  const parsed: unknown = JSON.parse(
    await readFile(join(process.cwd(), ".season-mock", name), "utf8")
  )
  return parsed
}

export async function GET(request: Request) {
  const { hostname: host, searchParams } = new URL(request.url)
  if (
    !localSeasonEnabled ||
    !["localhost", "127.0.0.1", "[::1]"].includes(host)
  ) {
    return new Response(null, { status: 404 })
  }

  const headers = { "Cache-Control": "no-store" }
  const selected = findSeason(
    gnosisSeasonEnabled ? searchParams.get("edition") : null
  )
  if (!selected)
    return NextResponse.json(
      { error: "Unknown mock edition." },
      { status: 404, headers }
    )
  const { editionId } = selected
  try {
    const deployment = gnosisSeasonEnabled
      ? await deploymentForGnosis(editionId)
      : localDeployment
          .omit({ leaderboard: true, results: true })
          .parse(await file("deployment.json"))
    if (!deployment)
      return NextResponse.json(
        { chainId: gnosis.id, editionId, pending: true },
        { headers }
      )
    const prefix = gnosisSeasonEnabled ? `gnosis-${editionId}-` : ""
    const [leaderboard, results] = await Promise.all([
      file(prefix + "leaderboard.json").catch(() => undefined),
      file(prefix + "merkle.json").catch(() => undefined),
    ])
    return NextResponse.json(
      withResults(deployment, { leaderboard, results }),
      { headers }
    )
  } catch {
    return NextResponse.json(
      {
        error: gnosisSeasonEnabled
          ? "Could not verify the Gnosis mock contracts."
          : "Start or restart pnpm season:mock:start to load a local Season.",
      },
      { status: 503, headers }
    )
  }
}
