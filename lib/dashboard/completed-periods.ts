import type { DashboardLoopSummary } from "./types"

// A stale snapshot cannot finish a period just because the wall clock advanced.
export function completedPeriods(loop: DashboardLoopSummary, cutoff: number) {
  return loop.periods.filter(
    (period) =>
      period.periodEndedAtUnix != null &&
      Number(period.periodEndedAtUnix) <= cutoff
  )
}

export function chartPeriods(loops: DashboardLoopSummary[], limit: number) {
  if (!loops.length || limit <= 0) return []
  // Compare only periods closed on every Loop in the cohort. A missing
  // period or an unverified end time must not become a zero on the chart.
  const available = loops.map(
    (loop) => new Set(loop.periods.map((p) => p.period))
  )
  return [...available[0]]
    .filter((period) => available.every((periods) => periods.has(period)))
    .sort((a, b) => a - b)
    .slice(-limit)
}
