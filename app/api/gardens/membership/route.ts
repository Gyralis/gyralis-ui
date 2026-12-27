import { env } from "@/env.mjs"
import { isAddress, zeroAddress } from "viem"
import { z } from "zod"

import { checkGardensMembership } from "@/lib/loops/gardens-membership"

const address = z
  .string()
  .trim()
  .refine((value) => isAddress(value) && value !== zeroAddress)
const requestSchema = z
  .object({
    userAddress: address,
    communityAddress: address,
  })
  .strict()

// Read-only pre-launch check. Only the existing registration route can
// authorize entry, using its fixed community for each live Loop.
export async function POST(request: Request) {
  const input = requestSchema.safeParse(await request.json().catch(() => null))
  if (!input.success) {
    return Response.json(
      { error: "Invalid wallet or community address." },
      { status: 400 }
    )
  }
  const endpoints = new Set(
    [
      env.GARDENS_1HIVE_SUBGRAPH_ENDPOINT,
      env.GARDENS_MARKEE_SUBGRAPH_ENDPOINT,
      ...(env.GARDENS_SUBGRAPH_ENDPOINTS ?? "")
        .split(",")
        .map((url) => url.trim()),
    ].filter((url): url is string => Boolean(url))
  )

  const signal = AbortSignal.timeout(8000)
  const results = await Promise.allSettled(
    [...endpoints].map((subgraphEndpoint) =>
      checkGardensMembership({ ...input.data, subgraphEndpoint, signal })
    )
  )
  if (results.some((result) => result.status === "fulfilled" && result.value))
    return Response.json({ member: true })
  if (!results.length || results.some((result) => result.status === "rejected"))
    return Response.json(
      { error: "Membership check unavailable." },
      { status: 503 }
    )
  return Response.json({ member: false })
}
