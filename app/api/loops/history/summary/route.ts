import { NextResponse } from "next/server"

import { getDashboardPageData } from "@/lib/dashboard"

export const dynamic = "force-dynamic"

export async function GET() {
  const dashboard = await getDashboardPageData()
  const tokenSummary =
    dashboard.tokenSummaries.length === 1 ? dashboard.tokenSummaries[0] : null

  return NextResponse.json({
    success: true,
    snapshotDate: dashboard.generatedAt,
    recordedAt: dashboard.generatedAt,
    coverage: dashboard.coverage,
    stats: {
      totalClaims: dashboard.overview.totalClaims,
      claimedHny: dashboard.overview.claimedHny,
      totalRegistrations: dashboard.overview.totalRegistrations,
      uniqueUsers: dashboard.overview.globalUniqueRegisteredUsers,
      uniqueClaimUsers: dashboard.overview.globalUniqueClaimUsers,
      walletConversionPercent: dashboard.overview.walletConversionPercent,
      claimRatePercent: dashboard.overview.claimParticipationRatePercent,
      totalDistributedAmount: dashboard.overview.totalDistributedAmount,
      totalDistributedSymbol: tokenSummary?.tokenSymbol ?? null,
    },
  })
}
