"use client"

import { useQuery } from "@tanstack/react-query"
import { motion } from "framer-motion"
import {
  LuCheck,
  LuCoins,
  LuLayers,
  LuRefreshCw,
  LuUsers,
} from "react-icons/lu"

import { coverageNote } from "@/lib/dashboard/community"
import {
  formatCount as fmt,
  milestones,
  type Milestone,
  type MilestoneData,
} from "@/lib/participation/milestones"
import { milestonesQuery } from "@/lib/participation/milestones-query"
import { InfoNotice } from "@/components/ui/info-notice"

import { useCardMotion } from "./card-motion-preview"
import { PageIntro, ProgressBar } from "./participation-ui"

const categories = {
  claims: { label: "Claim together", Icon: LuLayers },
  loopers: { label: "Community", Icon: LuUsers },
  hny: { label: "Distribution", Icon: LuCoins },
}

function Count({ value }: { value: number }) {
  const { mode, reducedMotion } = useCardMotion()
  return (
    <motion.strong
      key={value}
      initial={mode === "off" || reducedMotion ? false : { opacity: 0, y: 5 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32 }}
    >
      {fmt(value)}
    </motion.strong>
  )
}

function Meter({ item }: { item: Milestone }) {
  if (item.percent === null || item.current === null)
    return <span>HNY data unavailable</span>
  return (
    <div className="ms-meter">
      <ProgressBar value={item.percent} label={item.title} />
      <span>{item.percent}% complete</span>
      {item.status === "Completed" ? (
        <span className="ms-reached">
          <LuCheck aria-hidden /> Goal reached
        </span>
      ) : (
        <span>
          {fmt(Number((item.target - item.current).toFixed(3)))} to go
        </span>
      )}
    </div>
  )
}

function Goal({ item }: { item: Milestone }) {
  const { Icon, label } = categories[item.key]
  return (
    <article
      className="ms-goal p-surface"
      data-metric={item.key}
      data-status={item.status}
    >
      <span className="ms-label">{label}</span>
      <span className="ms-emblem">
        <Icon aria-hidden />
      </span>
      <h2 className="ms-goal-title">
        {item.featured && "Road to "}
        {item.title}
      </h2>
      <span className="ms-number">
        {item.current !== null && (
          <>
            <Count value={item.current} /> / {fmt(item.target)}
            {item.key === "hny" && " HNY"}
          </>
        )}
      </span>
      <Meter item={item} />
    </article>
  )
}

export function MilestoneSpotlight({ data }: { data: MilestoneData }) {
  const all = milestones(data)
  const cards = all.filter((item) => item.key !== "claims" || item.featured)
  return (
    <>
      <div className="p-milestones-grid">
        {cards.map((item) => (
          <Goal key={item.id} item={item} />
        ))}
      </div>
      {["Completed", "Upcoming"].map((status) => {
        const goals = all.filter(
          (item) => item.key === "claims" && item.status === status
        )
        if (!goals.length) return null
        return (
          <section key={status} className="ms-history">
            <h2>{status} claim milestones</h2>
            <ol>
              {goals.map((item) => (
                <li key={item.id} className="ms-step" data-status={status}>
                  <span className="ms-node" aria-hidden>
                    {status === "Completed" && <LuCheck />}
                  </span>
                  <strong>{item.title}</strong>
                </li>
              ))}
            </ol>
          </section>
        )
      })}
    </>
  )
}

function MilestonesLoading() {
  return (
    <div className="p-milestones-grid" role="status">
      <span className="sr-only">Loading community progress…</span>
      {(["claims", "loopers", "hny"] as const).map((key) => {
        const { Icon, label } = categories[key]
        return (
          <div
            key={key}
            aria-hidden
            className="ms-goal p-surface"
            data-metric={key}
          >
            <span className="ms-label">{label}</span>
            <span className="ms-emblem">
              <Icon />
            </span>
            <span className="ms-goal-title">
              <span className="ms-placeholder w-40" />
            </span>
            <span className="ms-number">
              <strong>
                <span className="ms-placeholder w-32" />
              </strong>
            </span>
            <div className="ms-meter">
              <div className="p-progress" />
              <span className="ms-placeholder w-24" />
              <span className="ms-placeholder w-16" />
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function MilestonesPage() {
  const query = useQuery(milestonesQuery)
  const data = query.data
  const note = data && coverageNote(data)
  return (
    <>
      <PageIntro
        title="Milestones"
        description="See what the Gyralis community has achieved together."
        action={
          data ? (
            <button
              type="button"
              className="p-text-link ms-refresh min-h-11"
              aria-label="Refresh milestone totals"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              {query.isFetching
                ? "Checking…"
                : (note ? "Last check " : "Updated ") +
                  new Date(data.checkedAt).toLocaleString(undefined, {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
              <LuRefreshCw aria-hidden />
            </button>
          ) : query.isPending ? (
            <span
              aria-hidden
              className="ms-refresh inline-flex min-h-11 items-center text-xs"
            >
              <span className="ms-placeholder w-40" />
            </span>
          ) : null
        }
      />
      {query.isPending && <MilestonesLoading />}
      {query.isError && (
        <InfoNotice>
          {data
            ? "Showing the last available totals."
            : "Claim totals are temporarily unavailable."}{" "}
          <button
            disabled={query.isFetching}
            className="underline"
            type="button"
            onClick={() => void query.refetch()}
          >
            {query.isFetching ? "Checking…" : "Try again"}
          </button>
        </InfoNotice>
      )}
      {data && (
        <>
          {note && <InfoNotice>{note}</InfoNotice>}
          <MilestoneSpotlight data={data} />
        </>
      )}
    </>
  )
}
