import type { getCommunityStats } from "@/lib/dashboard/get-dashboard-data"
import { COMMUNITY_CACHE_SECONDS } from "@/lib/dashboard/network-cache"

export type MilestoneData = Awaited<ReturnType<typeof getCommunityStats>>

const cacheMs = COMMUNITY_CACHE_SECONDS * 1000

// A remount must not extend the lifetime of a snapshot served from the server cache.
export function milestoneFreshness(
  checkedAt: string | undefined,
  fetchedAt: number
) {
  const remaining = Date.parse(checkedAt ?? "") + cacheMs - fetchedAt
  return Number.isFinite(remaining)
    ? Math.max(0, Math.min(cacheMs, remaining))
    : 0
}

export const formatCount = (n: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: 3 })
export function milestones(data: MilestoneData) {
  const goals = [10000, 15000, 25000, 50000]
  while (data.claims >= goals[goals.length - 1])
    goals.push(goals[goals.length - 1] * 2)
  const next = goals.find((n) => n > data.claims)!
  const make = (
    key: "claims" | "loopers" | "hny",
    target: number,
    title: string
  ) => {
    const current = data[key]
    const status =
      current === null
        ? "Unavailable"
        : current >= target
        ? "Completed"
        : key === "claims" && target > next
        ? "Upcoming"
        : "In progress"
    const percent =
      current === null
        ? null
        : Math.min(100, Math.floor((current / target) * 1000) / 10)
    return {
      id: `${key}-${target}`,
      key,
      title,
      target,
      current,
      status,
      percent,
      featured: key === "claims" && target === next,
    }
  }
  return [
    ...goals.map((goal) => make("claims", goal, `${goal / 1000}K claims`)),
    make("loopers", 1000, "1K registered wallets"),
    make("hny", 500, "500 HNY claimed"),
  ]
}
export type Milestone = ReturnType<typeof milestones>[number]
