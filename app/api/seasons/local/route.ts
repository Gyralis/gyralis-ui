import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { NextResponse } from "next/server"
import { createPublicClient, http } from "viem"
import { gnosis } from "viem/chains"

import { findUiSeason } from "@/config/gnosis-season.mjs"
import { gnosisSeasonEnabled, localSeasonEnabled } from "@/config/local-season"
import {
  localDeployment,
  withResults,
  withSeasonProofs,
} from "@/lib/season-pool/deployment"
import { createGnosisDeploymentReader } from "@/lib/season-pool/gnosis"

export const dynamic = "force-dynamic"

const client = createPublicClient({
  chain: gnosis,
  batch: { multicall: true },
  transport: http(gnosis.rpcUrls.default.http[0], {
    batch: true,
    retryCount: 1,
    timeout: 6000,
    fetchOptions: { cache: "no-store" },
  }),
})

const deploymentForGnosis = createGnosisDeploymentReader(client)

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
  const selected = findUiSeason(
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
    const data = gnosisSeasonEnabled
      ? withSeasonProofs(
          deployment,
          await file(`gnosis-${editionId}-merkle.json`).catch(() => undefined)
        )
      : withResults(deployment, {
          leaderboard: await file("leaderboard.json").catch(() => undefined),
          results: await file("merkle.json").catch(() => undefined),
        })
    if (!data.leaderboard && !data.results)
      return NextResponse.json(data, { headers })

    // A corrected proof or leaderboard can have the same on-chain root.
    // Revalidate the entire public response, including deployment identity.
    const body = JSON.stringify(data)
    const etag = `"${createHash("sha256").update(body).digest("hex")}"`
    if (request.headers.get("if-none-match") === etag)
      return new Response(null, { status: 304, headers: { ...headers, etag } })
    return new Response(body, {
      headers: { ...headers, etag, "Content-Type": "application/json" },
    })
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
