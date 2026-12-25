import type { ReactNode } from "react"
import Image from "next/image"
import Link from "next/link"
import { LuCheck } from "react-icons/lu"

import type { DailyRewardEstimate } from "@/lib/loops/daily-reward"
import { getStandardLoopTimerTitle } from "@/lib/loops/standard-loop-state"

export type LoopCardPart = "logo" | "rewards" | "loopers"
export const claimConfirmationMs = 2400
type RenderHint = (part: LoopCardPart) => ReactNode

// Presentation only. The directory and the walkthrough supply their own
// eligibility controls and actions without sharing wallet or transaction state.
export function LoopCardLayout({
  id,
  title,
  artwork,
  logo,
  help,
  compact,
  renderHint,
  children,
}: {
  id?: string
  title: string
  artwork: string
  logo: string
  help?: ReactNode
  compact?: { href?: string; reward: ReactNode }
  renderHint?: RenderHint
  children?: ReactNode
}) {
  const heading = (
    <>
      <div className="p-loop-art p-mini-loop-art">
        <Image
          src={artwork}
          alt=""
          fill
          sizes="(max-width: 640px) 90vw, 320px"
          className={artwork.includes("images/") ? "is-orbit" : ""}
        />
      </div>
      <span className="p-mini-loop-logo">
        <Image src={logo} alt="" width={36} height={36} />
        {renderHint?.("logo")}
      </span>
      <div className="p-mini-loop-body">
        <h3>{title}</h3>
        {compact?.reward}
      </div>
    </>
  )
  return (
    <article
      id={id}
      className={`p-loop-card ${
        compact ? "p-loop-card-compact" : "p-loop-card-large"
      } p-surface`}
      data-magic-bento-card=""
    >
      {compact?.href ? (
        <Link
          href={compact.href}
          className="p-mini-loop-link"
          aria-label={`View ${title}`}
        >
          {heading}
        </Link>
      ) : (
        <div className="p-mini-loop-link">{heading}</div>
      )}
      {children}
      {help}
    </article>
  )
}

export function LoopClaimLayout({
  reward,
  registeredCount,
  rewardLoading = false,
  loopersLoading = false,
  rewardRetry,
  loopersRetry,
  renderHint,
  children,
}: {
  reward?: DailyRewardEstimate
  registeredCount?: number
  rewardLoading?: boolean
  loopersLoading?: boolean
  rewardRetry?: ReactNode
  loopersRetry?: ReactNode
  renderHint?: RenderHint
  children: ReactNode
}) {
  return (
    <div className="p-loop-claim-panel">
      <dl className="p-loop-claim-metrics">
        <div
          title={
            renderHint
              ? undefined
              : "Estimated total rewards for this Loop over 24 hours, shared across its participants. The claim button shows your individual claimable payout."
          }
        >
          <dt>Daily reward pool</dt>
          <dd aria-busy={rewardLoading}>
            {reward ? (
              <>
                {["0", "0.00", "—"].includes(reward.value) ? "" : "≈ "}
                {reward.value} <span>{reward.symbol}</span>
              </>
            ) : (
              "—"
            )}
            {renderHint?.("rewards")}
          </dd>
          {rewardRetry}
        </div>
        <div
          title={
            renderHint
              ? undefined
              : "Registered Loopers in the current contract period."
          }
        >
          <dt>Registered</dt>
          <dd aria-busy={loopersLoading}>
            {registeredCount?.toLocaleString("en-US") ?? "—"}
            {renderHint?.("loopers")}
          </dd>
          {loopersRetry}
        </div>
      </dl>
      <div className="p-loop-claim-action">{children}</div>
    </div>
  )
}

export function LoopCountdownAction({
  timing,
  label = getStandardLoopTimerTitle("entered"),
}: {
  timing?: string
  label?: string
}) {
  const updating = timing === "00:00:00"
  return (
    <div className="p-loop-claim-complete p-loop-claim-waiting">
      <span className="p-loop-claim-waiting-detail">
        {updating ? (
          "Updating Loop…"
        ) : !timing ? (
          "Checking time…"
        ) : (
          <>
            {label === "Accumulation starts in" ? "Starts in" : label}:{" "}
            <span role="timer" aria-live="off">
              {timing}
            </span>
          </>
        )}
      </span>
    </div>
  )
}

export function ClaimedLoopAction({
  timing,
  justClaimed,
  nextPeriod = false,
  confirmationLabel = "Claimed",
}: {
  timing?: string
  justClaimed: boolean
  nextPeriod?: boolean
  confirmationLabel?: string
}) {
  const showConfirmation = justClaimed || !timing
  const label = showConfirmation
    ? confirmationLabel
    : timing === "00:00:00"
    ? "Updating Loop…"
    : nextPeriod
    ? "Next period in:"
    : "Next claim in:"

  return (
    <div className="p-loop-claim-complete">
      <span className="sr-only" role="status">
        Claim confirmed.
      </span>
      {showConfirmation && <LuCheck aria-hidden="true" />}
      <span>{label}</span>
      {!showConfirmation && timing !== "00:00:00" && (
        <span role="timer" aria-live="off">
          {timing}
        </span>
      )}
    </div>
  )
}
