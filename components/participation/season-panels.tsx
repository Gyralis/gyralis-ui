"use client"

import { useId, useState, type ComponentProps, type ReactNode } from "react"
import dynamic from "next/dynamic"
import Image from "next/image"
import Link from "next/link"
import { HiCalendarDays, HiFire, HiTrophy } from "react-icons/hi2"
import {
  LuArrowDown,
  LuArrowRight,
  LuAward,
  LuCheck,
  LuInfo,
  LuShieldCheck,
  LuTrophy,
} from "react-icons/lu"

import { gnosisSeasonEnabled, localSeasonEnabled } from "@/config/local-season"
import { seasonDayCount, seasonGames } from "@/lib/participation/season-games"
import {
  canEnter,
  earlyBirdBonus,
  guaranteedPrizePool,
  previewTicketSerial,
  seasonEdition,
  seasonLabel,
  seasonMilestones,
  seasonMonth,
  seasonPhases,
  seasonPrizePool,
  seasonStart,
  type SeasonPhase,
} from "@/lib/participation/season-preview"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { InfoNotice } from "@/components/ui/info-notice"

import { PageIntro, ProgressBar } from "./participation-ui"
import { useSeason } from "./season-context"
import { SeasonDayPills } from "./season-day-pills"
import { SeasonPointsValue } from "./season-points-value"

export const LocalSeasonPanel = localSeasonEnabled
  ? dynamic(
      () => import("./local-season-panel").then((mod) => mod.LocalSeasonPanel),
      { ssr: false }
    )
  : null

const GnosisRules = gnosisSeasonEnabled
  ? dynamic(
      () => import("./local-season-panel").then((mod) => mod.GnosisRules),
      { ssr: false }
    )
  : null

export function SeasonControls() {
  const { state, reset, failNext, setFailNext, pending, dispatch, rank } =
    useSeason()
  return (
    <details className="s-preview-controls">
      <summary>
        <LuInfo /> Preview controls <span>Try every Season stage</span>
      </summary>
      <div>
        <p>
          Sample activity for checking the UX. Entry payments, points and prize
          claims are simulated. Live Loop links open the existing app.
        </p>
        <label>
          Season stage
          <select
            value={state.phase}
            disabled={Boolean(pending)}
            onChange={(event) => reset(event.target.value as SeasonPhase)}
          >
            {(
              Object.entries(seasonPhases) as [
                SeasonPhase,
                (typeof seasonPhases)[SeasonPhase]
              ][]
            ).map(([key, phase]) => (
              <option key={key} value={key}>
                {phase.label}
              </option>
            ))}
          </select>
        </label>
        {state.phase === "prizes" && state.registered && (
          <label>
            Prize outcome
            <select
              disabled={Boolean(pending)}
              value={(rank ?? Infinity) <= 35 ? "winning" : "outside"}
              onChange={(event) =>
                dispatch({
                  type: "placement",
                  winning: event.target.value === "winning",
                })
              }
            >
              <option value="winning">In a paid position</option>
              <option value="outside">Outside paid positions</option>
            </select>
          </label>
        )}
        {state.phase !== "announced" && !canEnter(state.phase) && (
          <label className="s-checkbox">
            <input
              type="checkbox"
              disabled={Boolean(pending)}
              checked={!state.registered}
              onChange={(event) =>
                dispatch({ type: "viewer", registered: !event.target.checked })
              }
            />{" "}
            View as an unregistered visitor
          </label>
        )}
        <label className="s-checkbox">
          <input
            type="checkbox"
            checked={failNext}
            disabled={Boolean(pending)}
            onChange={(event) => setFailNext(event.target.checked)}
          />{" "}
          Fail next entry, refund or prize action
        </label>
        <button
          className="p-text-link"
          disabled={Boolean(pending)}
          onClick={() => reset(state.phase)}
        >
          Reset this stage
        </button>
        <small>
          Viewing{" "}
          {new Date(seasonPhases[state.phase].date).toLocaleString("en-GB", {
            timeZone: "UTC",
            day: "numeric",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })}{" "}
          UTC
        </small>
      </div>
    </details>
  )
}

export function SeasonEntryButton() {
  const { state, transact, pending, entries } = useSeason()
  const [dialog, setDialog] = useState<"entry" | "refund" | null>(null)
  const [accepted, setAccepted] = useState(false)
  const [network, setNetwork] = useState(false)
  const [funded, setFunded] = useState(false)
  const [connected, setConnected] = useState(false)
  const isRefund = dialog === "refund"
  const canRefund = state.phase === "registration" && state.registered
  const success = dialog === "entry" ? state.registered : !state.registered
  return (
    <>
      {canRefund ? (
        <button
          className="p-button secondary"
          onClick={() => {
            setDialog("refund")
            setAccepted(false)
          }}
        >
          Manage entry <LuArrowRight />
        </button>
      ) : !state.registered && canEnter(state.phase) ? (
        <button
          className="p-button"
          onClick={() => {
            setDialog("entry")
            setAccepted(false)
          }}
        >
          Enter Season · 1 USDC <LuArrowRight />
        </button>
      ) : !state.registered ? (
        <span className="s-muted">Season registration is closed</span>
      ) : null}
      <Dialog
        open={Boolean(dialog)}
        onOpenChange={(open) => {
          if (!open && !pending) setDialog(null)
        }}
      >
        <DialogContent className="participation-theme participation-dialog dark">
          <DialogHeader>
            <p className="p-eyebrow">{seasonLabel} · Base</p>
            <DialogTitle>
              {success
                ? isRefund
                  ? "Entry withdrawn"
                  : "You're in the Loop."
                : isRefund
                ? "Manage your Season entry"
                : "Enter Season Games"}
            </DialogTitle>
            <DialogDescription>
              {success
                ? "This interaction is a preview. No funds moved."
                : "Interactive preview only. These steps do not connect a wallet or move funds."}
            </DialogDescription>
          </DialogHeader>
          {success ? (
            <div className="s-entry-success">
              <LuShieldCheck />
              <h3>
                {isRefund
                  ? "1 USDC refund preview complete"
                  : "Your Season entry is confirmed"}
              </h3>
              <p>
                {isRefund
                  ? "You can enter again before registration closes. Network fees are not refunded."
                  : state.phase === "late"
                  ? "Your eligible claims and streaks since January 1 are included. Progress in Season Games updates automatically."
                  : `Keep your entry until January 1 to earn the Early Bird badge and +${earlyBirdBonus} SP.`}
              </p>
              <button className="p-button" onClick={() => setDialog(null)}>
                Continue <LuArrowRight />
              </button>
            </div>
          ) : (
            <>
              <div className="s-entry-price">
                <span>
                  {isRefund ? "Entry fee to refund" : "Your entry"}
                  <small>Network fees are separate</small>
                </span>
                <strong>1 USDC</strong>
              </div>
              <ul className="s-entry-terms">
                <li>Season: January 1–{seasonDayCount}, 2027 · UTC</li>
                <li>Full entry-fee refund before January 1, 00:00 UTC</li>
                <li>No withdrawal or refund after the Season begins</li>
                <li>
                  Top participants will share the prize pool of at least $
                  {guaranteedPrizePool}.
                </li>
                <li>Final payout table published after January 4, 00:00 UTC</li>
              </ul>
              <p className="p-caption">
                {entries} entries currently. Entry does not grant individual
                Loop eligibility.{" "}
                <Link
                  href="/loops"
                  onClick={() => setDialog(null)}
                  className="p-text-link"
                >
                  Check Loop requirements <LuArrowRight />
                </Link>
              </p>
              {!isRefund && (
                <div className="s-payment-steps">
                  <button
                    className="p-button secondary"
                    disabled={Boolean(pending) || connected}
                    onClick={() => setConnected(true)}
                  >
                    {connected ? (
                      <>
                        <LuCheck /> Wallet preview connected
                      </>
                    ) : (
                      "1. Preview wallet connection"
                    )}
                  </button>
                  <button
                    className="p-button secondary"
                    disabled={!connected || Boolean(pending) || network}
                    onClick={() => setNetwork(true)}
                  >
                    {network ? (
                      <>
                        <LuCheck /> Base selected
                      </>
                    ) : (
                      "2. Preview switch to Base"
                    )}
                  </button>
                  <button
                    className="p-button secondary"
                    disabled={!network || Boolean(pending) || funded}
                    onClick={() => setFunded(true)}
                  >
                    {funded ? (
                      <>
                        <LuCheck /> 1 USDC + network fee available
                      </>
                    ) : (
                      "3. Preview funded wallet"
                    )}
                  </button>
                </div>
              )}
              <label className="s-checkbox">
                <input
                  type="checkbox"
                  checked={accepted}
                  disabled={Boolean(pending)}
                  onChange={(event) => setAccepted(event.target.checked)}
                />
                {isRefund
                  ? "Withdraw my entry and remove my Early Bird eligibility."
                  : "I understand the entry fee, deadlines and individual Loop requirements."}
              </label>
              <button
                className="p-button"
                disabled={
                  !accepted ||
                  Boolean(pending) ||
                  (!isRefund && (!connected || !network || !funded))
                }
                onClick={() => transact(isRefund ? "refund" : "register")}
              >
                {pending
                  ? "Awaiting preview confirmation…"
                  : isRefund
                  ? "Preview withdrawal · 1 USDC refund"
                  : "Preview payment · 1 USDC"}
              </button>
            </>
          )}
          {state.message && (
            <p className="s-status" role="status">
              {state.message}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}

const seasonHighlights = [
  {
    icon: HiCalendarDays,
    title: `${seasonDayCount} days of claiming`,
    description: "You can claim from multiple Season Loops each day.",
  },
  {
    icon: HiFire,
    title: "Streaks & Season Games",
    description: "Build Loop streaks and complete games for bonuses.",
  },
  {
    icon: HiTrophy,
    title: "Earn Season Points & win prizes",
    description: "Top participants share the prize pool.",
  },
]

export function SeasonPageHeader(props: ComponentProps<typeof PageIntro>) {
  return (
    <>
      <PageIntro {...props} />
      <SeasonHeader compact />
    </>
  )
}

export function SeasonHeader({
  pageHeader = false,
  title = "Gyralis Claiming Season",
  compact = false,
}: {
  pageHeader?: boolean
  title?: string
  compact?: boolean
}) {
  const Heading = pageHeader ? "h1" : "h2"
  const { state } = useSeason()
  const serial = previewTicketSerial(state)
  const [showDetails, setShowDetails] = useState(false)
  const detailsId = useId()
  if (LocalSeasonPanel) return <LocalSeasonPanel />
  const showRegistrationNotice =
    !state.registered && (state.phase === "announced" || canEnter(state.phase))
  return (
    <header
      className={compact ? "s-season-header is-compact" : "s-season-header"}
    >
      <div className="s-ticket">
        <div className="s-ticket-stub">
          <Image
            src="/images/season-stub.png"
            alt=""
            fill
            sizes="(max-width: 680px) 100vw, 250px"
            priority
          />
          <SeasonDayPills title="Season ticket" ticket />
          {serial && (
            <span className="s-ticket-serial">
              <span className="sr-only">Preview ticket number </span>
              {serial}
            </span>
          )}
          <div className="s-ticket-details">
            <div>
              <span>Season</span>
              <strong>{seasonEdition}</strong>
            </div>
            <div>
              <span>Entry</span>
              <strong>TBA</strong>
            </div>
            <small>GYR - {seasonEdition} BETA EDITION</small>
          </div>
        </div>
        <div className="s-ticket-body">
          <Image
            src="/images/season-ribbon.png"
            alt=""
            fill
            sizes="(max-width: 680px) 100vw, (max-width: 1250px) 78vw, 840px"
            priority
          />
          <div className="s-season-header-copy">
            <Image src="/gyralis-logo.svg" width={52} height={46} alt="" />
            <div className="s-ticket-title">
              <Heading>{title}</Heading>
            </div>
            <p>One participation layer. Many ways to earn.</p>
            <div className="s-header-actions">
              <button
                type="button"
                className="p-button"
                aria-expanded={showDetails}
                aria-controls={detailsId}
                onClick={() => setShowDetails((open) => !open)}
              >
                {showDetails ? "Show less" : "Learn more"}
                <LuArrowDown aria-hidden="true" />
              </button>
              {showRegistrationNotice && (
                <span>Registration available soon</span>
              )}
            </div>
          </div>
          <div className="s-hero-metrics">
            <div aria-label={`$${guaranteedPrizePool} guaranteed prize pool`}>
              <strong>${guaranteedPrizePool}</strong>
              <small>Guaranteed prize pool</small>
            </div>
            <div>
              <strong>
                <time dateTime={seasonStart.slice(0, 7)}>{seasonMonth}</time>
              </strong>
            </div>
          </div>
        </div>
      </div>
      <div
        className="s-ticket-reveal"
        id={detailsId}
        aria-hidden={!showDetails}
      >
        <div>
          <div className="s-ticket-info">
            {seasonHighlights.map(({ icon: Icon, title, description }) => (
              <div className="s-info-ticket" key={title}>
                <div className="s-info-stub" aria-hidden="true">
                  <Icon />
                </div>
                <Image
                  src="/images/season-ribbon.png"
                  alt=""
                  fill
                  sizes="(max-width: 780px) 100vw, 352px"
                />
                <dl>
                  <dt>{title}</dt>
                  <dd>{description}</dd>
                </dl>
              </div>
            ))}
          </div>
        </div>
      </div>
    </header>
  )
}

export { SeasonPoints as SeasonScore } from "./season-points"

function SeasonRuleSection({
  value,
  title,
  summary,
  children,
}: {
  value: string
  title: string
  summary?: string
  children: ReactNode
}) {
  return (
    <AccordionItem value={value} className="p-surface s-rule-section">
      <AccordionTrigger className="s-rule-trigger">
        <span>
          <strong>{title}</strong>
          {summary && <span className="s-rule-summary">{summary}</span>}
        </span>
      </AccordionTrigger>
      <AccordionContent className="s-rule-content">
        <div className="s-panel">{children}</div>
      </AccordionContent>
    </AccordionItem>
  )
}

export function SeasonRules() {
  const { state, entries, pending, transact, rank } = useSeason()
  const pool = seasonPrizePool(entries)
  const [open, setOpen] = useState(false)
  const inPaidPosition =
    state.registered && (rank ?? Infinity) <= Math.ceil(entries * 0.15)
  const published = state.phase !== "announced" && !canEnter(state.phase)
  if (GnosisRules) return <GnosisRules />
  return (
    <Accordion
      type="multiple"
      defaultValue={["calendar"]}
      className="s-rules-grid"
    >
      <SeasonRuleSection
        value="calendar"
        title="Season Calendar"
        summary={`Jan 1–${seasonDayCount} · Registration date TBA`}
      >
        <div className="s-timeline">
          {[
            [
              "TBA",
              "Season registration",
              "Registration details will be announced here.",
            ],
            [
              "Jan 1",
              "Season starts",
              "Entries lock. Late registration continues with backdated activity.",
            ],
            [
              "Jan 4",
              "Late entry closes",
              "Final entries, pool and payout structure can be published.",
            ],
            [
              `Jan ${seasonDayCount}`,
              "Last day to claim",
              "Scoring closes at the end of the day UTC. Results then enter review.",
            ],
            [
              "After review",
              "Final results and prizes",
              "No fixed prize-opening date. Claiming opens after approval.",
            ],
          ].map(([date, title, copy]) => (
            <div key={title}>
              <small>{date}</small>
              <strong>{title}</strong>
              <p>{copy}</p>
            </div>
          ))}
        </div>
      </SeasonRuleSection>
      <SeasonRuleSection value="prizes" title="Prize Pool">
        <h2>
          ${pool}{" "}
          <small>
            {pool > guaranteedPrizePool
              ? `USD · $${guaranteedPrizePool} guaranteed`
              : "USD guaranteed"}
          </small>
        </h2>
        {state.phase !== "announced" && (
          <div className="s-prize-facts">
            <span>
              <strong>{entries}</strong>{" "}
              {published ? "entries" : "current entries"}
            </span>
            <span>
              <strong>{Math.ceil(entries * 0.15)}</strong>{" "}
              {published ? "paid places" : "provisional paid places"}
            </span>
          </div>
        )}
        <InfoNotice className="w-full">
          <strong className="block">
            Top participants will share the prize pool.
          </strong>
          Your Season Points determine your rank, not a fixed cash value.
        </InfoNotice>
      </SeasonRuleSection>
      <SeasonRuleSection value="points" title="How to Earn Season Points">
        <ol className="s-rule-list">
          <li>
            <strong>
              Claim daily ·{" "}
              <span className="s-rule-points">
                <SeasonPointsValue as="span" value={1} size="sm" showPlus /> per
                claim
              </span>
            </strong>
            <span>
              You can claim from multiple regular Season Loops each day. Each
              Loop has its own daily claim.
            </span>
          </li>
          <li>
            <strong>Build Season streaks</strong>
            <span>
              Claim on consecutive days in the same regular Season Loop. Each
              Loop’s Season streak starts at zero, separate from your all-time
              streak. Earn each bonus once per Loop per Season.
            </span>
            <div className="s-rule-milestones">
              {seasonMilestones.map((milestone) => (
                <span key={milestone.streak}>
                  {milestone.streak} days{" "}
                  <SeasonPointsValue
                    as="span"
                    value={milestone.points}
                    size="sm"
                    showPlus
                  />
                </span>
              ))}
            </div>
          </li>
          <li>
            <strong>
              Complete Season Games for{" "}
              <span className="s-rule-points">extra bonus points</span>
            </strong>
            <span>{seasonGames.map((game) => game.title).join(" · ")}</span>
          </li>
        </ol>
      </SeasonRuleSection>
      <SeasonRuleSection
        value="participation"
        title="Participation Rules"
        summary="Entry, Season streaks and rankings"
      >
        <div className="s-callout">
          <LuAward />
          <p>
            <strong>
              Early Bird badge ·{" "}
              <span className="s-rule-points">
                <SeasonPointsValue
                  as="span"
                  value={earlyBirdBonus}
                  size="sm"
                  showPlus
                />{" "}
                bonus
              </span>
            </strong>
            <br />
            Register before January 1 and keep your entry until the Season
            starts to earn this one-time bonus.
          </p>
        </div>
        <p>
          Late entrants receive eligible activity from January 1. Limited-place
          game qualification remains provisional until late registration closes.
        </p>
        <p>
          Season streaks are tracked separately for each regular Season Loop.
          Missing a day resets only that Loop’s Season streak. You keep the SP
          you’ve earned.
        </p>
        <p>
          Season streak bonuses count only toward your{" "}
          <span className="s-rule-points">Season Points (SP)</span>. The
          All-Time leaderboard ranks players separately by GP.
        </p>
        <p>
          Loop claim rewards remain yours even if you finish outside paid
          positions. Tie-breaking rules must be approved before launch.
        </p>
        <Link className="p-text-link" href="/loops">
          Check individual Loop requirements <LuArrowRight />
        </Link>
      </SeasonRuleSection>
      {(state.phase === "review" || state.phase === "prizes") && (
        <section className="p-surface s-panel s-prize-state">
          <LuTrophy />
          <div>
            <h2>
              {state.phase === "review"
                ? "Results under review"
                : !inPaidPosition
                ? "Outside paid positions in this preview"
                : state.prizeClaimed
                ? "Prize claim preview complete"
                : "Prize claiming follows approved results"}
            </h2>
            <p>
              {state.phase === "review"
                ? "Scoring has ended. Standings are provisional, and prizes cannot be claimed yet."
                : !inPaidPosition
                ? "There is no Season placement prize in this scenario. Your rewards earned from Loop claims remain yours. Final results still require review and approved tie rules."
                : "Final allocations, the payout table and prize asset are pending. You can inspect the claim interaction without moving funds."}
            </p>
          </div>
          {state.phase === "prizes" && inPaidPosition && (
            <button
              className="p-button secondary"
              disabled={state.prizeClaimed}
              onClick={() => setOpen(true)}
            >
              {state.prizeClaimed ? "Preview completed" : "Preview prize claim"}
            </button>
          )}
        </section>
      )}
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!pending) setOpen(value)
        }}
      >
        <DialogContent className="participation-theme participation-dialog dark">
          <DialogHeader>
            <DialogTitle>
              {state.prizeClaimed
                ? "Claim preview complete"
                : "Preview your prize claim"}
            </DialogTitle>
            <DialogDescription>
              Interaction preview only. No funds move. Your final allocation and
              prize asset depend on the approved payout table and final results.
            </DialogDescription>
          </DialogHeader>
          <button
            className="p-button"
            disabled={Boolean(pending) || state.prizeClaimed}
            onClick={() => transact("prize")}
          >
            {pending
              ? "Awaiting preview confirmation…"
              : state.prizeClaimed
              ? "Preview complete"
              : "Preview confirmation"}
          </button>
          {state.message && (
            <p className="s-status" role="status">
              {state.message}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </Accordion>
  )
}

export function StreakMilestones({
  streak,
  earned,
  name,
}: {
  streak: number
  earned: number[]
  name: string
}) {
  const next = seasonMilestones.find((m) => !earned.includes(m.streak))
  return (
    <div className="s-streak-progress">
      <div className="s-streak-label">
        <strong>{streak}-day streak</strong>
        <span>
          {next ? (
            <>
              {next.streak - streak} more to{" "}
              <SeasonPointsValue
                as="span"
                value={next.points}
                size="xs"
                showPlus
              />
            </>
          ) : (
            "All milestones earned"
          )}
        </span>
      </div>
      <div className="s-streak-markers">
        {seasonMilestones.map((m) => (
          <span
            className={earned.includes(m.streak) ? "is-earned" : ""}
            key={m.streak}
            aria-label={`${name}: ${m.streak} days, ${m.points} bonus SP, ${
              earned.includes(m.streak) ? "earned" : "not earned"
            }`}
          >
            {earned.includes(m.streak) && <LuCheck />}
            {m.streak}
            <SeasonPointsValue as="span" value={m.points} size="xs" showPlus />
          </span>
        ))}
      </div>
      <ProgressBar
        value={next ? (streak / next.streak) * 100 : 100}
        label={`${name} next streak milestone`}
      />
    </div>
  )
}
