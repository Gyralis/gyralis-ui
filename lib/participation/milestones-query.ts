import { queryOptions } from "@tanstack/react-query"

import { COMMUNITY_CACHE_SECONDS } from "@/lib/dashboard/network-cache"

import { milestoneFreshness, type MilestoneData } from "./milestones"

const cacheMs = COMMUNITY_CACHE_SECONDS * 1000

function refreshDelay(checkedAt: string | undefined, updatedAt: number) {
  if (!checkedAt) return 0
  // Next can return the previous snapshot while revalidating. Give that
  // refresh time to finish before another visit or focus event checks again.
  return milestoneFreshness(checkedAt, updatedAt) || 30_000
}

export const milestonesQuery = queryOptions({
  queryKey: ["milestones"],
  queryFn: async (): Promise<MilestoneData> => {
    // A quick tab switch should share the public request already in flight.
    const response = await fetch("/api/loops/milestones", {
      signal: AbortSignal.timeout(45_000),
    })
    if (!response.ok) throw new Error("Milestones unavailable")
    return (await response.json()) as MilestoneData
  },
  retry: 1,
  gcTime: 3 * cacheMs,
  staleTime: ({ state }) =>
    refreshDelay(state.data?.checkedAt, state.dataUpdatedAt),
  refetchInterval: ({ state }) => {
    if (state.fetchStatus !== "idle") return false
    if (state.status === "error") return cacheMs
    const delay = refreshDelay(state.data?.checkedAt, state.dataUpdatedAt)
    const remaining = state.dataUpdatedAt + delay - Date.now()
    return remaining > 0 ? remaining : 30_000
  },
  refetchIntervalInBackground: false,
})
