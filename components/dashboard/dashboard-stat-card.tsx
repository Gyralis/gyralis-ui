import type { ReactNode } from "react"

type DashboardStatCardProps = {
  label: string
  value: string
  icon: ReactNode
  highlightStat: string
  stats: Record<string, string | null>
}

export function DashboardStatCard({
  label,
  value,
  icon,
  highlightStat,
  stats,
}: DashboardStatCardProps) {
  return (
    <article className="p-surface dashboard-total">
      <h3>
        <span aria-hidden>{icon}</span>
        {label}
      </h3>
      <strong>{value}</strong>
      <dl className="dashboard-metrics">
        {Object.entries(stats).map(
          ([name, amount]) =>
            amount != null && (
              <div key={name}>
                <dt>{name}</dt>
                <dd
                  className={
                    name === highlightStat ? "is-highlighted" : undefined
                  }
                >
                  {amount}
                </dd>
              </div>
            )
        )}
      </dl>
    </article>
  )
}
