import { Skeleton } from "@/components/ui/skeleton"

export default function DashboardLoading() {
  return (
    <div role="status" className="dashboard-loading">
      <span className="sr-only">Loading dashboard statistics…</span>
      <div className="p-section-title dashboard-heading">
        <h2>Overview</h2>
        <span>All time</span>
      </div>
      <div className="dashboard-totals" aria-hidden>
        {[0, 1].map((key) => (
          <div className="p-surface dashboard-total" key={key}>
            <Skeleton className="h-5 w-36 bg-foreground/10" />
            <Skeleton className="my-3 h-10 w-28 bg-foreground/10" />
            <Skeleton className="mt-3 h-10 w-3/4 bg-foreground/10" />
          </div>
        ))}
      </div>
      <Skeleton className="mt-3 h-32 rounded-xl bg-foreground/5" />
      <Skeleton className="mt-8 h-6 w-32 bg-foreground/10" />
      <Skeleton className="mt-4 h-36 rounded-xl bg-foreground/5" />
    </div>
  )
}
