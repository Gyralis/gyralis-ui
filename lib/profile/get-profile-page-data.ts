import "server-only"

import { unstable_cache } from "next/cache"
import { loopDashboardMeta } from "@/data/loop-dashboard-meta"
import { LoopCardData, LoopCardsData } from "@/data/loops-data"
import { env } from "@/env.mjs"
import { isAddress } from "viem"

import { getGlobalLeaderboardRank } from "@/lib/db/clients/leaderboard.client"
import { getUserLoopStatsForUser } from "@/lib/db/clients/loop-stats.client"
import { normalizeDbAddress } from "@/lib/db/ids"
import { isIncludedScoringLoopId } from "@/lib/scoring/loop-filters"
import { parseEarnedStreakBonuses } from "@/lib/scoring/responses"
import {
  BASE_MARKEE_SCORING_LOOP_ID,
  BASE_SCORING_CHAIN_ID,
  BASE_TRUE_LOOPERS_SCORING_LOOP_ID,
} from "@/lib/scoring/subgraph-client"
import { EarnedStreakBonus } from "@/lib/scoring/types"

import {
  PROFILE_CACHE_SECONDS,
  PROFILE_RANK_CACHE_TAG,
  PROFILE_STATS_CACHE_TAG,
  profileStatsCacheTag,
} from "./profile-cache"

type LoopStatsRecord = Awaited<
  ReturnType<typeof getUserLoopStatsForUser>
>[number]

export interface ProfileLoopMetadata {
  id: number
  title: string
  by: string
  sponsorName: string
  address: string | null
  chainId: number
  chainName: string
  contractType: LoopCardData["contractType"] | null
  logoUrl?: string
  communityLogoUrl?: string
  eligibilityLogoUrl?: string
  sponsorLogoUrl?: string
  enabled: boolean
  archived: boolean
}

export interface ProfileLoopStats {
  id: string
  userAddress: string
  loopId: number
  chainId: number
  totalClaims: number
  claimPoints: number
  streakBonusPoints: number
  totalPoints: number
  currentStreak: number
  longestStreak: number
  lastClaimedPeriod: number | null
  earnedStreakBonuses: EarnedStreakBonus[]
  metadata: ProfileLoopMetadata
}

export interface ProfilePageData {
  address: string
  lastStatsUpdatedAt: string | null
  loopStats: ProfileLoopStats[]
  hasActivity: boolean
  globalRank: number | null
}

const chainNameById: Record<number, string> = {
  100: "Gnosis",
  8453: "Base",
}

function loopMetadataKey(chainId: number, loopId: number) {
  return `${chainId}-${loopId}`
}

const loopMetadataByKey = new Map(
  LoopCardsData.map((loop) => [loopMetadataKey(loop.chainId, loop.id), loop])
)

// Historical scoring IDs are distinct from directory and factory IDs.
const archivedBaseLoops = new Map([
  [BASE_MARKEE_SCORING_LOOP_ID, loopDashboardMeta["markee-gardens"]],
  [BASE_TRUE_LOOPERS_SCORING_LOOP_ID, loopDashboardMeta["true-loopers"]],
])

function truncateAddress(address: string) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`
}

function toLoopMetadata(stats: LoopStatsRecord): ProfileLoopMetadata {
  const archive =
    stats.chainId === BASE_SCORING_CHAIN_ID &&
    archivedBaseLoops.get(stats.loopId)
  if (archive) {
    return {
      id: stats.loopId,
      title: archive.title,
      by: archive.by,
      sponsorName: archive.by,
      address: null,
      chainId: stats.chainId,
      chainName: archive.chainName,
      contractType: archive.contractType,
      logoUrl: archive.logoSrc,
      enabled: false,
      archived: true,
    }
  }

  const loop = loopMetadataByKey.get(
    loopMetadataKey(stats.chainId, stats.loopId)
  )

  if (loop) {
    return {
      id: loop.id,
      title: loop.title,
      by: loop.by,
      sponsorName: loop.sponsorName ?? loop.by,
      address: loop.address ?? null,
      chainId: loop.chainId,
      chainName: loop.chainName,
      contractType: loop.contractType,
      logoUrl:
        loop.communityLogoUrl ?? loop.eligibilityLogoUrl ?? loop.sponsorLogoUrl,
      communityLogoUrl: loop.communityLogoUrl,
      eligibilityLogoUrl: loop.eligibilityLogoUrl,
      sponsorLogoUrl: loop.sponsorLogoUrl,
      enabled: loop.enabled,
      archived: false,
    }
  }

  return {
    id: stats.loopId,
    title: `Loop #${stats.loopId}`,
    by: "",
    sponsorName: "",
    address: null,
    chainId: stats.chainId,
    chainName: chainNameById[stats.chainId] ?? `Chain ${stats.chainId}`,
    contractType: null,
    enabled: false,
    archived: false,
  }
}

function mapLoopStats(stats: LoopStatsRecord): ProfileLoopStats {
  return {
    id: stats.id,
    userAddress: stats.userAddress,
    loopId: stats.loopId,
    chainId: stats.chainId,
    totalClaims: stats.totalClaims,
    claimPoints: stats.claimPoints,
    streakBonusPoints: stats.streakBonusPoints,
    totalPoints: stats.totalPoints,
    currentStreak: stats.currentStreak,
    longestStreak: stats.longestStreak,
    lastClaimedPeriod: stats.lastClaimedPeriod,
    earnedStreakBonuses: parseEarnedStreakBonuses(stats.earnedStreakBonuses),
    metadata: toLoopMetadata(stats),
  }
}

export function getBlockExplorerAddressUrl(chainId: number, address: string) {
  if (chainId === 100) return `https://gnosisscan.io/address/${address}`
  if (chainId === 8453) return `https://basescan.org/address/${address}`
  return null
}

export function formatProfileAddress(address: string) {
  return truncateAddress(address)
}

async function fetchProfileStats(address: string) {
  // Match scoring sync. Gnosis #1 is excluded, but Base #1 is Markee.
  const loopStats = (await getUserLoopStatsForUser(address)).filter(
    (loop) =>
      loop.chainId !== env.GYRALIS_SUBGRAPH_CHAIN_ID ||
      isIncludedScoringLoopId(loop.loopId)
  )
  const latestUpdate = loopStats.reduce<Date | null>(
    (latest, loop) =>
      !latest || loop.updatedAt > latest ? loop.updatedAt : latest,
    null
  )

  return {
    address,
    // ISO strings keep cache hits and misses identical after JSON serialization.
    lastStatsUpdatedAt: latestUpdate?.toISOString() ?? null,
    loopStats: loopStats.map(mapLoopStats).sort((left, right) => {
      return (
        right.totalPoints - left.totalPoints ||
        right.totalClaims - left.totalClaims ||
        left.loopId - right.loopId
      )
    }),
    hasActivity: loopStats.length > 0,
  }
}

const getCachedGlobalRank = unstable_cache(
  getGlobalLeaderboardRank,
  ["profile-global-rank-v1"],
  { revalidate: PROFILE_CACHE_SECONDS, tags: [PROFILE_RANK_CACHE_TAG] }
)

export async function getProfileStatsData(rawAddress: string) {
  if (!isAddress(rawAddress)) return null
  const address = normalizeDbAddress(rawAddress)
  return unstable_cache(
    () => fetchProfileStats(address),
    ["profile-stats-v2", address],
    {
      revalidate: PROFILE_CACHE_SECONDS,
      tags: [PROFILE_STATS_CACHE_TAG, profileStatsCacheTag(address)],
    }
  )()
}

export async function getProfilePageData(
  rawAddress: string
): Promise<ProfilePageData | null> {
  if (!isAddress(rawAddress)) return null
  const address = normalizeDbAddress(rawAddress)
  const [stats, globalRank] = await Promise.all([
    getProfileStatsData(address),
    getCachedGlobalRank(address),
  ])
  if (!stats) return null
  return { ...stats, globalRank }
}
