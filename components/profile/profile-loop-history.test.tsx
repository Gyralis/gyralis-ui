import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { getProfileStatsData } from "@/lib/profile/get-profile-page-data"
import {
  getAchievementLoopStatuses,
  getNextStreakMilestone,
  groupProfileLoops,
} from "@/lib/profile/profile-opportunities"
import { ProfileSections } from "@/components/participation/profile-sections"

import { LoopActivityTable } from "./profile-page-view"

const readStats = vi.hoisted(() => vi.fn())
const account = vi.hoisted(() => ({ address: "", isConnected: false }))
vi.mock("wagmi", () => ({ useAccount: () => account }))
vi.mock("server-only", () => ({}))
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }))
vi.mock("@/env.mjs", () => ({ env: { GYRALIS_SUBGRAPH_CHAIN_ID: 100 } }))
vi.mock("@/lib/db/clients/loop-stats.client", () => ({
  getUserLoopStatsForUser: readStats,
}))
vi.mock("@/lib/db/clients/leaderboard.client", () => ({
  getGlobalLeaderboardRank: vi.fn(),
}))
vi.mock("@/components/blockchain/wallet-connect", () => ({
  WalletConnect: () => null,
}))
vi.mock("@/components/ui/badge", () => ({
  Badge: ({ children }: React.PropsWithChildren) => <span>{children}</span>,
}))
vi.mock("./profile-wallet-address-sync", () => ({
  ProfileWalletAddressSync: () => null,
}))
vi.mock("./profile-claim-rate", () => ({ ProfileClaimRate: () => null }))
vi.mock("./profile-level-progress", () => ({
  ProfileLevelProgress: () => null,
}))

const wallet = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
function record(chainId: number, loopId: number, claims: number) {
  return {
    id: `${chainId}-${loopId}`,
    userAddress: wallet,
    chainId,
    loopId,
    totalClaims: claims,
    claimPoints: claims,
    streakBonusPoints: 2,
    totalPoints: claims + 2,
    earnedStreakBonuses: [{ streak: 3, points: 2 }],
    currentStreak: 3,
    longestStreak: 3,
    lastClaimedPeriod: 10,
    updatedAt: new Date(),
  }
}

describe("Profile Loop history", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React)
    readStats.mockResolvedValue([
      record(100, 1, 100),
      record(100, 2, 100),
      record(100, 3, 10),
      record(8453, 9, 5),
      record(8453, 1, 8),
      record(8453, 6, 4),
      record(8453, 7, 3),
      record(100, 6, 3),
    ])
  })
  afterEach(() => vi.unstubAllGlobals())

  it("archives only the two Base scoring IDs and keeps their earned GP", async () => {
    const { loopStats } = (await getProfileStatsData(wallet))!
    const { active, archived, other } = groupProfileLoops(loopStats)
    expect(active.map((l) => l.metadata.title)).toEqual([
      "1Hive Gardens",
      "RWAGMI Token Launcher",
    ])
    expect(archived.map((l) => l.metadata.title)).toEqual([
      "Markee Gardens",
      "True Loopers",
    ])
    expect(other.map((l) => l.metadata.title)).toEqual(["Loop #6", "Loop #7"])
    expect(loopStats.reduce((sum, l) => sum + l.totalPoints, 0)).toBe(45)
    expect(archived.map(getNextStreakMilestone)).toEqual([null, null])
    const earned = getAchievementLoopStatuses(loopStats, 3)
    expect(
      earned
        .filter((l) => l.archived && l.earned && !l.active)
        .map((l) => l.key)
    ).toEqual(["8453-1", "8453-6"])
  })

  it("separates archived and unmatched records in the merged Overview", async () => {
    const { loopStats } = (await getProfileStatsData(wallet))!
    const overview = renderToStaticMarkup(
      <LoopActivityTable loops={loopStats} />
    )
    expect(overview).toContain("Archived Loops (2) · 16 GP")
    expect(overview).toContain("Other recorded activity (2) · 10 GP")
    expect(overview).not.toContain("<details open")
    expect(overview).not.toContain("Archived loop #")
    const profile = { ...(await getProfileStatsData(wallet))!, globalRank: 4 }
    const renderProfile = () =>
      renderToStaticMarkup(
        <ProfileSections data={profile}>Activity by Loop</ProfileSections>
      )
    expect(renderProfile()).toContain("Public profile")
    expect(renderProfile()).not.toContain(">Seasons</button>")
    account.address = wallet.toUpperCase()
    account.isConnected = true
    expect(renderProfile()).toContain("My profile")
    expect(renderProfile()).not.toContain(">Activity</button>")
    account.isConnected = false
  })

  it("shows a connection prompt without sample wallet stats", () => {
    const html = renderToStaticMarkup(<ProfileSections />)
    expect(html).toContain("Connect your wallet")
    expect(html).not.toMatch(/Mati0x|151|196|True Looper/)
  })

  it("omits empty groups and handles an archive-only profile", async () => {
    readStats.mockResolvedValue([record(8453, 1, 8)])
    const data = (await getProfileStatsData(wallet))!
    expect(data.hasActivity).toBe(true)
    const html = renderToStaticMarkup(
      <LoopActivityTable loops={data.loopStats} />
    )
    expect(html).toContain("Archived Loops (1) · 10 GP")
    expect(html).not.toContain("Other recorded activity")
    expect(
      renderToStaticMarkup(<LoopActivityTable loops={[]} />)
    ).not.toContain("<details")
  })
})
