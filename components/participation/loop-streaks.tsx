"use client"

import { useEffect, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { LoopCardsData, type LoopCardData } from "@/data/loops-data"
import { useConnectModal } from "@rainbow-me/rainbowkit"
import { useQuery } from "@tanstack/react-query"
import { LuChevronLeft, LuChevronRight, LuWallet } from "react-icons/lu"
import { useAccount } from "wagmi"

import { getSeasonStreaks } from "@/lib/participation/get-season-streaks"
import { loopLogo } from "@/lib/participation/loop-artwork"
import { seasonLabel } from "@/lib/participation/season-preview"
import {
  findProfileStreak,
  getStreakCardState,
  type ProfileStreakRecord,
} from "@/lib/profile/streak-card-state"
import { scoringConfig } from "@/lib/scoring/config"
import { InfoNotice } from "@/components/ui/info-notice"
import { Skeleton } from "@/components/ui/skeleton"
import { StreakMilestoneIcon } from "@/components/loops/streak-milestone-icon"
import { ProfileDetails } from "@/components/profile/profile-details"
import { StreakPointsInfo } from "@/components/profile/streak-points-info"

import { useParticipationSearch } from "./participation-shell"
import { EmptyState } from "./participation-ui"
import { formatSeasonPoints, SeasonPointsValue } from "./season-points-value"

export const seasonStreaksTitle = "Season claiming streaks"
const activeLoops = LoopCardsData.filter((loop) => loop.enabled)

function InactiveSeasonNotice() {
  return (
    <InfoNotice>
      <strong>No active Season.</strong> Each Loop starts a fresh streak when
      the Season begins. Season Points stay separate from all-time GP.
    </InfoNotice>
  )
}

export function LoopStreaks({ activeSeasonId }: { activeSeasonId?: string }) {
  return (
    <section className="p-streaks" aria-labelledby="season-streaks-title">
      <header className="p-streaks-heading">
        <div>
          <p className="p-eyebrow">{seasonLabel.toUpperCase()}</p>
          <div className="p-streaks-title">
            <h2 id="season-streaks-title">{seasonStreaksTitle}</h2>
            <StreakPointsInfo scope="season" />
          </div>
        </div>
      </header>
      {activeSeasonId ? (
        <ActiveSeasonStreaks seasonId={activeSeasonId} />
      ) : (
        <InactiveSeasonNotice />
      )}
    </section>
  )
}

function ActiveSeasonStreaks({ seasonId }: { seasonId: string }) {
  const { address } = useAccount()
  const { openConnectModal } = useConnectModal()
  const wallet = address?.toLowerCase()
  const search = useParticipationSearch().trim().toLowerCase()
  const profile = useQuery({
    queryKey: ["season-streaks", seasonId, wallet],
    enabled: Boolean(wallet),
    queryFn: async ({ signal }) => {
      if (!wallet)
        throw new Error("Connect a wallet to load Season claiming streaks")
      return getSeasonStreaks(wallet, signal)
    },
    staleTime: 30_000,
    refetchInterval: false,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    retry: 1,
  })
  const display = profile.data
  const rebuildRequired =
    profile.error instanceof Error &&
    profile.error.message === "Season scoring rebuild required"
  const loops = activeLoops
    .filter(
      (loop) => display?.season && findProfileStreak(loop, display.season.loops)
    )
    .filter((loop) => `${loop.title} ${loop.by}`.toLowerCase().includes(search))
    .map((loop) => ({
      loop,
      stats: findProfileStreak(loop, display?.loopStats ?? []),
    }))
    .sort(
      (a, b) => (b.stats?.currentStreak ?? 0) - (a.stats?.currentStreak ?? 0)
    )

  if (display && !display.season) return <InactiveSeasonNotice />

  return (
    <>
      <InfoNotice>
        Follow each Loop’s daily claim streak and the Season Points it earns. SP
        stays separate from all-time GP.
      </InfoNotice>
      {display?.season && <p className="p-caption">{display.season.name}</p>}
      {!wallet ? (
        <div className="p-streaks-message p-surface">
          <LuWallet aria-hidden="true" />
          <h3>Your next streak starts here.</h3>
          <p>
            Connect your wallet to see your Season claiming streaks and
            completed SP milestones.
          </p>
          <button
            className="p-button secondary small"
            type="button"
            onClick={openConnectModal}
          >
            Connect wallet
          </button>
        </div>
      ) : profile.isPending ? (
        <div
          className="p-season-streak-table-wrap is-loading"
          role="status"
          aria-label="Loading Season claiming streaks"
        >
          <div className="p-season-streak-table" aria-hidden="true">
            <div className="p-season-streak-table-head">
              <span className="p-season-streak-loop-heading">Loop</span>
              <span className="p-season-streak-progress-column-heading">
                <span>Season claim streak:</span>
                <span className="p-season-streak-table-head-note">
                  {scoringConfig.streakBonuses.at(-1)?.streak ?? 30} days
                </span>
              </span>
              <span className="p-season-streak-points-heading">
                Streak points
              </span>
            </div>
            <div className="p-season-streak-rowgroup">
              {activeLoops.map((loop) => (
                <div
                  className="p-season-streak-row is-loading"
                  key={`${loop.chainId}-${loop.id}`}
                >
                  <div className="p-season-streak-loop">
                    <Skeleton className="size-10 rounded-full" />
                    <Skeleton className="h-4 w-28" />
                  </div>
                  <div className="p-season-streak-progress">
                    <Skeleton className="h-3 w-full rounded-full" />
                  </div>
                  <div className="p-season-streak-points">
                    <Skeleton className="h-7 w-20" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          {profile.isError && (
            <div className="p-streaks-message p-surface" role="status">
              <h3>
                {rebuildRequired
                  ? "This Season needs a scoring rebuild."
                  : profile.data
                  ? "Showing your last saved Season claiming streaks."
                  : "Your Season claiming streaks couldn’t be loaded."}
              </h3>
              <p>
                {rebuildRequired
                  ? "The current Season isn’t ready yet. Saved records from earlier seasons are separate."
                  : "Try again to check this Season."}
              </p>
              {process.env.NODE_ENV === "development" && wallet && (
                <Link
                  className="p-button secondary small"
                  href={`/season-test?address=${wallet}&seasonId=test-2026-08-10-oct-10`}
                >
                  Test saved August–October streaks
                </Link>
              )}
              <button
                type="button"
                className="p-button secondary small"
                onClick={() => void profile.refetch()}
              >
                Try again
              </button>
            </div>
          )}
          {display?.season &&
            (loops.length ? (
              <SeasonStreakTable
                rows={loops.map(({ loop, stats }) => ({
                  loop,
                  stats,
                  multiplier:
                    findProfileStreak(loop, display.season?.loops ?? [])
                      ?.multiplier ?? 1,
                }))}
              />
            ) : (
              <EmptyState
                title="No matching streaks"
                description="Try another Loop name in the search."
              />
            ))}
        </>
      )}
    </>
  )
}

export type SeasonStreakTableRow = {
  loop: LoopCardData
  stats?: ProfileStreakRecord
  multiplier?: number
}

export function SeasonStreakTable({
  rows,
  ariaLabel = "Season streak progress",
}: {
  rows: SeasonStreakTableRow[]
  ariaLabel?: string
}) {
  const goal = scoringConfig.streakBonuses.at(-1)?.streak ?? 30

  return (
    <div
      className="p-season-streak-table-wrap"
      role="region"
      aria-label={`${ariaLabel} — scroll horizontally for all columns`}
      tabIndex={0}
    >
      <div
        className="p-season-streak-table"
        role="table"
        aria-label={ariaLabel}
      >
        <div className="p-season-streak-table-head" role="row">
          <span role="columnheader" className="p-season-streak-loop-heading">
            Loop
          </span>
          <span
            role="columnheader"
            className="p-season-streak-progress-column-heading"
          >
            <span>Season claim streak:</span>
            <span className="p-season-streak-table-head-note">{goal} days</span>
          </span>
          <span role="columnheader" className="p-season-streak-points-heading">
            Streak points
          </span>
        </div>
        <div className="p-season-streak-rowgroup" role="rowgroup">
          {rows.map((row) => (
            <SeasonStreakTableRowView
              key={`${row.loop.chainId}-${row.loop.id}`}
              {...row}
              goal={goal}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

function SeasonStreakTableRowView({
  loop,
  stats,
  multiplier = 1,
  goal: goalLimit,
}: SeasonStreakTableRow & { goal: number }) {
  const { streak, completed, milestones } = getStreakCardState(stats)
  const visibleCount = Math.min(20, goalLimit)
  const maxWindowStart = Math.max(0, goalLimit - visibleCount)
  const pageStep = Math.max(1, Math.floor(visibleCount / 2))
  const recommendedWindowStart = Math.max(
    0,
    Math.min(streak - visibleCount, maxWindowStart)
  )
  const [windowStart, setWindowStart] = useState(recommendedWindowStart)
  useEffect(() => {
    setWindowStart((start) => {
      if (streak <= start || streak > start + visibleCount) {
        return recommendedWindowStart
      }
      return start
    })
  }, [recommendedWindowStart, streak, visibleCount])
  const earnedPoints =
    stats?.earnedStreakBonuses.reduce((sum, bonus) => sum + bonus.points, 0) ??
    0
  const streakLabel = `${streak} of ${goalLimit} consecutive claims`
  const pointMilestones = milestones.map((milestone) => {
    const reward =
      stats?.earnedStreakBonuses.find(
        (bonus) => bonus.streak === milestone.streak
      )?.points ?? Math.round(milestone.points * multiplier * 100) / 100
    const status = getMilestoneStatusLabel(milestone.status)
    const claimsToGo = Math.max(0, milestone.streak - streak)
    const progress =
      milestone.status === "completed"
        ? "Earned this Season"
        : milestone.status === "uncredited"
        ? "Awaiting credit"
        : `${claimsToGo} ${claimsToGo === 1 ? "claim" : "claims"} to go`

    return { milestone, reward, status, progress }
  })

  return (
    <div className="p-season-streak-row" role="row">
      <div className="p-season-streak-loop" role="cell">
        <Image
          className="p-season-streak-logo"
          src={loopLogo(loop)}
          alt=""
          width={40}
          height={40}
        />
        <span className="p-season-streak-loop-copy">
          <strong>{loop.title}</strong>
        </span>
      </div>
      <div className="p-season-streak-progress" role="cell">
        <div className="p-season-streak-bar-frame">
          <button
            type="button"
            className="p-season-streak-window-control"
            aria-label="Show earlier streak periods"
            title="Show earlier periods"
            disabled={windowStart === 0}
            onClick={() =>
              setWindowStart((start) => Math.max(0, start - pageStep))
            }
          >
            <LuChevronLeft aria-hidden="true" />
          </button>
          <div
            className="p-season-streak-day-bar"
            role="meter"
            style={{
              gridTemplateColumns: `repeat(${visibleCount}, minmax(0, 1fr))`,
            }}
            aria-label={`${loop.title} current streak progress`}
            aria-valuemin={0}
            aria-valuemax={goalLimit}
            aria-valuenow={Math.min(streak, goalLimit)}
            aria-valuetext={`${streakLabel}; ${completed} of ${
              milestones.length
            } point milestones earned; showing periods ${windowStart + 1}–${
              windowStart + visibleCount
            }`}
          >
            {Array.from({ length: visibleCount }, (_, offset) => {
              const count = windowStart + offset + 1
              const earnedBonus = stats?.earnedStreakBonuses.find(
                (bonus) => bonus.streak === count
              )
              return (
                <div
                  key={count}
                  aria-hidden="true"
                  className="p-season-streak-day"
                  title={
                    earnedBonus
                      ? `${count}-claim streak: ${formatSeasonPoints(
                          earnedBonus.points,
                          true
                        )} SP earned this Season`
                      : undefined
                  }
                >
                  {earnedBonus && (
                    <SeasonPointsValue
                      value={earnedBonus.points}
                      size="xs"
                      showPlus
                      showUnit={false}
                      className="p-season-streak-milestone-value"
                    />
                  )}
                  <span
                    className={`p-season-streak-pill${
                      count <= streak ? " is-filled" : ""
                    }`}
                  />
                </div>
              )
            })}
          </div>
          <button
            type="button"
            className="p-season-streak-window-control"
            aria-label="Show later streak periods"
            title="Show later periods"
            disabled={windowStart >= maxWindowStart}
            onClick={() =>
              setWindowStart((start) =>
                Math.min(maxWindowStart, start + pageStep)
              )
            }
          >
            <LuChevronRight aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="p-season-streak-points" role="cell">
        <ProfileDetails
          label={`${loop.title}: total earned ${formatSeasonPoints(
            earnedPoints
          )} Season Points; show streak bonus details`}
          align="end"
          className="p-season-streak-popover"
          trigger={
            <div
              className="p-season-streak-earned-total"
              title="Show streak point details"
            >
              <SeasonPointsValue value={earnedPoints} showPlus />
            </div>
          }
        >
          <div className="p-season-streak-popover-content">
            <div>
              <p className="p-eyebrow">{loop.title}</p>
              <strong>Streak point breakdown</strong>
            </div>
            <div
              className="p-season-streak-popover-milestones"
              role="list"
              aria-label="Streak point milestones"
            >
              {pointMilestones.map(
                ({ milestone, reward, status, progress }) => (
                  <div
                    className={`p-season-streak-popover-milestone is-${milestone.status}`}
                    key={milestone.streak}
                    role="listitem"
                  >
                    <span className="p-season-streak-popover-badge">
                      <StreakMilestoneIcon
                        streak={milestone.streak}
                        disabled={milestone.status === "locked"}
                        glowing={milestone.status === "completed"}
                      />
                      {milestone.streak}
                    </span>
                    <span className="p-season-streak-popover-milestone-copy">
                      <strong>{status}</strong>
                      <small>{progress}</small>
                    </span>
                    <SeasonPointsValue value={reward} size="sm" showPlus />
                  </div>
                )
              )}
            </div>
          </div>
        </ProfileDetails>
      </div>
    </div>
  )
}

function getMilestoneStatusLabel(status: string) {
  switch (status) {
    case "completed":
      return "earned"
    case "uncredited":
      return "awaiting credit"
    case "in-progress":
      return "in progress"
    default:
      return "locked"
  }
}
