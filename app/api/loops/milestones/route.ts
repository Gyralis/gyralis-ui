import { NextResponse } from "next/server"
import { isAddress } from "viem"

import { getMilestones } from "@/lib/participation/get-milestones"

export const dynamic = "force-dynamic"
export async function GET(request: Request) {
  const wallet = new URL(request.url).searchParams.get("wallet") || undefined
  if (wallet && !isAddress(wallet, { strict: false }))
    return NextResponse.json({ error: "Invalid address" }, { status: 400 })
  try {
    return NextResponse.json(await getMilestones(wallet), {
      headers: { "Cache-Control": "private, no-store" },
    })
  } catch {
    return NextResponse.json(
      { error: "Milestones unavailable" },
      { status: 503 }
    )
  }
}
