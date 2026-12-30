"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import {
  LuArrowRight,
  LuCheckCircle2,
  LuFlame,
  LuSparkles,
  LuWallet,
} from "react-icons/lu"
import { MdOutlineGames } from "react-icons/md"
import { useAccount } from "wagmi"

import {
  localSeasonEnabled,
  seasonNetwork,
  seasonPreviewEnabled,
} from "@/config/local-season"
import {
  canEnter,
  guaranteedPrizePool,
  lateEntryClose,
  seasonLabel,
  seasonMonth,
  seasonPhases,
  seasonStart,
  type SeasonPhase,
} from "@/lib/participation/season-preview"
import { formatShortMonth } from "@/lib/utils/time"

import { useSeason } from "./season-context"
import { SeasonEntryButton } from "./season-panels"
import { SeasonPointsValue } from "./season-points-value"

const shortSeasonMonth = formatShortMonth(seasonStart)

// Keep both sidebar views informational until Season entry is live.
export function showSidebarAnnouncement(phase: SeasonPhase) {
  return phase === "announced" || canEnter(phase)
}

function SeasonGuide() {
  return (
    <>
      <div className="p-sp-welcome">
        <h2>How to earn SP</h2>
      </div>
      <dl className="p-sp-guide">
        <div>
          <dt className="p-sp-source-label">
            <LuCheckCircle2 aria-hidden="true" /> Loop claims
          </dt>
          <dd>
            <SeasonPointsValue value={1} showPlus size="sm" />
          </dd>
        </div>
        <div>
          <dt className="p-sp-source-label">
            <LuFlame aria-hidden="true" /> Season streaks
          </dt>
          <dd>Bonus SP</dd>
        </div>
        <div>
          <dt className="p-sp-source-label">
            <MdOutlineGames aria-hidden="true" /> Season Games
          </dt>
          <dd>Bonus SP</dd>
        </div>
      </dl>
    </>
  )
}

function SeasonCountdown() {
  const { countdownEndsAt } = useSeason()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => {
      const time = Date.now()
      setNow(time)
      if (time >= countdownEndsAt) window.clearInterval(timer)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [countdownEndsAt])
  const remaining = Math.max(0, Math.ceil((countdownEndsAt - now) / 1000))
  const days = Math.floor(remaining / 86400)
  const clock = [
    Math.floor(remaining / 3600) % 24,
    Math.floor(remaining / 60) % 60,
    remaining % 60,
  ]
    .map((unit) => String(unit).padStart(2, "0"))
    .join(":")
  return (
    <div className="p-sp-welcome">
      <h2>Season starts in</h2>
      <div
        className="p-sp-countdown"
        role="timer"
        aria-label={`Time until ${seasonLabel} starts`}
      >
        {days}d {clock}
      </div>
      <p>
        Your entry is confirmed. Scoring starts{" "}
        <time dateTime={seasonStart}>Jan 1 at 00:00 UTC</time>.
      </p>
    </div>
  )
}

function UpcomingSeason({
  compact,
  announced,
}: {
  compact: boolean
  announced: boolean
}) {
  const { state } = useSeason()
  return (
    <section
      className={`p-season-points p-surface p-sp-upcoming${
        compact ? " is-compact" : ""
      }`}
      aria-label="Upcoming Season"
    >
      <header className="p-sp-header">
        <p className="p-eyebrow">{seasonLabel}</p>
        {compact && announced ? (
          <span className="s-pill">Upcoming</span>
        ) : (
          <time dateTime={seasonStart.slice(0, 7)}>
            {compact ? `Upcoming ${shortSeasonMonth}` : seasonMonth}
          </time>
        )}
      </header>
      {announced ? (
        <>
          {compact ? (
            <div className="p-sp-welcome border-b border-white/5">
              <h2>
                <time dateTime={seasonStart.slice(0, 7)}>{seasonMonth}</time>
              </h2>
              <p>
                <strong className="text-primary">${guaranteedPrizePool}</strong>{" "}
                Guaranteed prize pool
              </p>
            </div>
          ) : (
            <SeasonGuide />
          )}
          <footer className="p-sp-footer">
            <Link href="/games?view=bonus#season-games">
              Explore Season Games <LuArrowRight aria-hidden="true" />
            </Link>
          </footer>
        </>
      ) : (
        <>
          {state.registered ? (
            <SeasonCountdown />
          ) : (
            <div className="p-sp-welcome">
              <h2>Registration is open</h2>
              <p>
                Enter before{" "}
                <time dateTime={seasonStart}>Jan 1 at 00:00 UTC</time> for early
                entry. Late registration closes{" "}
                <time dateTime={lateEntryClose}>Jan 4 at 00:00 UTC</time>.
              </p>
            </div>
          )}
          <SeasonEntryButton />
        </>
      )}
    </section>
  )
}

function PublicSeasonInformation() {
  const { state, entries } = useSeason()
  return (
    <div className="p-sp-public-season">
      <div className="p-sp-header">
        <h3>{seasonLabel}</h3>
        <span
          className="p-sp-preview"
          title="Season information uses the selected preview stage."
        >
          Preview
        </span>
      </div>
      <p>{seasonPhases[state.phase].label}</p>
      <p>{seasonMonth}</p>
      <dl>
        <div>
          <dt>Guaranteed prize pool</dt>
          <dd>${guaranteedPrizePool}</dd>
        </div>
        <div>
          <dt>Entries in preview</dt>
          <dd>{entries.toLocaleString("en-US")}</dd>
        </div>
      </dl>
      <Link className="p-text-link" href="/leaderboard?view=season">
        Season leaderboard <LuArrowRight aria-hidden="true" />
      </Link>
    </div>
  )
}

export function SeasonPoints({ compact = false }: { compact?: boolean }) {
  if (localSeasonEnabled) {
    return (
      <Link href="/games#local-season" className="p-button secondary">
        {seasonNetwork} Season entry <LuArrowRight aria-hidden="true" />
      </Link>
    )
  }
  return seasonPreviewEnabled ? <PreviewPoints compact={compact} /> : null
}

function PreviewPoints({ compact }: { compact: boolean }) {
  const { state, score, rank, entries } = useSeason()
  const { isConnected } = useAccount()
  const announced = compact
    ? showSidebarAnnouncement(state.phase)
    : state.phase === "announced"
  if (announced || state.phase === "registration") {
    return <UpcomingSeason compact={compact} announced={announced} />
  }
  if (!isConnected || !state.registered) {
    return (
      <section
        className={`p-season-points p-surface${compact ? " is-compact" : ""}`}
        aria-label={
          isConnected
            ? "Your Season and public information"
            : "Connect to your Season"
        }
      >
        <div className="p-sp-welcome">
          {isConnected && <LuWallet aria-hidden="true" />}
          <h2>{isConnected ? "Join the Season" : "Your Season stats here"}</h2>
          <p>
            {isConnected
              ? canEnter(state.phase)
                ? `Enter ${seasonLabel} to compete for a place on the leaderboard.`
                : `You haven’t entered ${seasonLabel}. Registration is closed; follow the standings below.`
              : "Connect your wallet to see how your claims and streaks add up this Season."}
          </p>
          {isConnected && canEnter(state.phase) && (
            <>
              <SeasonEntryButton />
              <small>
                {state.phase === "late"
                  ? "Entry closes Jan 4, 00:00 UTC. Eligible activity since Jan 1 is included."
                  : "Entry-fee refunds are available before the start."}
              </small>
            </>
          )}
        </div>
        {isConnected && <PublicSeasonInformation />}
      </section>
    )
  }
  const hasRank = rank != null
  const sources = [
    {
      label: "Claims",
      value: score.claims,
      description: "Eligible claims this Season",
      href: "/loops",
      Icon: LuCheckCircle2,
    },
    {
      label: "Streaks",
      value: score.streaks,
      description: "Bonuses from your Season streaks",
      href: "/loops?view=streaks",
      Icon: LuFlame,
    },
    {
      label: "Season Games",
      value: score.games,
      description: "Bonuses from Season Games",
      href: "/games?view=bonus",
      Icon: MdOutlineGames,
    },
  ]

  return (
    <section
      className={`p-season-points p-surface${compact ? " is-compact" : ""}`}
      aria-label="Season Points (SP) breakdown"
    >
      <header className="p-sp-header">
        <div className="p-sp-heading">
          <LuSparkles aria-hidden="true" />
          <h2>
            {state.registered ? "Season Points" : "Potential Season Points"}
          </h2>
        </div>
        <span
          className="p-sp-preview"
          title="Design preview. These sample scores are not your live wallet scores."
        >
          Preview
        </span>
      </header>

      <div className="p-sp-overview">
        <p className="p-eyebrow p-sp-season-label">{seasonLabel}</p>
        <span className="p-sp-rank-label">Rank</span>
        <div className="p-sp-total">
          <SeasonPointsValue
            value={score.total}
            size={compact ? "xl" : "hero"}
          />
        </div>
        <Link className="p-sp-rank" href="/leaderboard?view=season">
          <div className="p-sp-rank-value">
            <strong>{hasRank ? rank.toLocaleString("en-US") : "—"}</strong>
            {hasRank && <small>/{entries.toLocaleString("en-US")}</small>}
          </div>
          {!hasRank && <small>Not ranked yet</small>}
        </Link>
      </div>

      {hasRank && rank <= Math.ceil(entries * 0.15) && (
        <p className="p-sp-placement">
          Currently in a paid position · Provisional
        </p>
      )}

      <nav className="p-sp-sources" aria-label="Ways to earn Season Points">
        {sources.map(({ label, value, description, href, Icon }) => (
          <Link
            href={href}
            key={label}
            className="p-sp-source"
            title={description}
          >
            <span className="p-sp-source-label">
              <Icon aria-hidden="true" />
              {label}
              <LuArrowRight className="p-sp-source-arrow" aria-hidden="true" />
            </span>
            <SeasonPointsValue value={value} size={compact ? "sm" : "md"} />
            {!compact && <small>{description}</small>}
          </Link>
        ))}
      </nav>

      <footer className="p-sp-footer">
        {score.earlyBirdPoints > 0 && (
          <p>
            Includes{" "}
            <SeasonPointsValue
              as="span"
              value={score.earlyBirdPoints}
              size="xs"
              showPlus
            />{" "}
            for the Early Bird badge.
          </p>
        )}
        <Link href="/leaderboard?view=season">
          Season leaderboard <LuArrowRight aria-hidden="true" />
        </Link>
      </footer>
    </section>
  )
}
