"use client"

import { useEffect, useRef, useState } from "react"
import type { LoopCardData } from "@/data/loops-data"
import { useConnectModal } from "@rainbow-me/rainbowkit"
import { LuWallet } from "react-icons/lu"
import { useAccount } from "wagmi"

import type { DailyRewardEstimate } from "@/lib/loops/daily-reward"
import { pollPeriodBoundary } from "@/lib/loops/period-boundary"
import { TooltipProvider } from "@/components/ui/tooltip"
import { RwagmiTokenEligibility } from "@/components/loops/rwagmi-token-eligibility"
import { LoopClaimAction } from "@/components/loops/sections/loop-claim-action"
import type {
  LoopActionViewModel,
  LoopPeriodViewData,
  SectionState,
} from "@/components/loops/sections/loop-section-types"
import type { LoopersViewData } from "@/components/loops/sections/loopers-section"
import { useStandardLoopCardController } from "@/components/loops/standard-loop/use-standard-loop-card-controller"
import { useSuperLoopCardController } from "@/components/loops/super-loop/use-super-loop-card-controller"

import {
  claimConfirmationMs,
  ClaimedLoopAction,
  LoopClaimLayout,
  LoopCountdownAction,
} from "./loop-card-layout"

export { ClaimedLoopAction, LoopCountdownAction }

export function LoopClaimPanel({ loop }: { loop: LoopCardData }) {
  if (!loop.enabled) {
    return (
      <div className="p-loop-claim-panel">
        <div className="p-loop-claim-action">
          <button type="button" className="p-button secondary" disabled>
            {loop.statusLabel ?? "Inactive"}
          </button>
        </div>
      </div>
    )
  }

  return loop.contractType === "superLoop" || loop.super ? (
    <StreamingClaimPanel loop={loop} />
  ) : (
    <StandardClaimPanel loop={loop} />
  )
}

function StandardClaimPanel({ loop }: { loop: LoopCardData }) {
  const controller = useStandardLoopCardController(loop)
  return <ClaimPanelView loop={loop} {...controller} />
}

function StreamingClaimPanel({ loop }: { loop: LoopCardData }) {
  const controller = useSuperLoopCardController(loop)
  return <ClaimPanelView loop={loop} {...controller} />
}

interface ClaimPanelViewProps {
  loop: LoopCardData
  action: LoopActionViewModel
  dailyRewards: SectionState<DailyRewardEstimate>
  loopers: SectionState<LoopersViewData>
  period: SectionState<LoopPeriodViewData>
  refresh: () => Promise<void>
}

export function ClaimPanelView({
  loop,
  action,
  dailyRewards,
  loopers,
  period,
  refresh,
}: ClaimPanelViewProps) {
  const { isConnected } = useAccount()
  const { openConnectModal } = useConnectModal()
  const reward = sectionData(dailyRewards)
  const participation = sectionData(loopers)
  const periodData = sectionData(period)
  const { timing, retry } = useClaimPeriod(periodData, refresh)
  const justClaimed = useClaimConfirmation(action.status)
  const model = {
    ...action,
    label:
      action.status === "enter"
        ? "Register"
        : action.status === "entered"
        ? "Registered"
        : action.label,
  }
  const waitingForPeriod =
    !action.isPending && ["entered", "active"].includes(action.status)
  const claimAction =
    action.status === "claimed" ? (
      <ClaimedLoopAction
        timing={timing}
        justClaimed={justClaimed}
        nextPeriod={periodData?.timerTitle === "Accumulation starts in"}
      />
    ) : waitingForPeriod ? (
      <LoopCountdownAction timing={timing} label={periodData?.timerTitle} />
    ) : (
      <div aria-live="polite" aria-atomic="true">
        <TooltipProvider delayDuration={150}>
          <LoopClaimAction chainId={loop.chainId} model={model} />
        </TooltipProvider>
      </div>
    )

  return (
    <LoopClaimLayout
      reward={reward}
      registeredCount={participation?.registeredCount}
      rewardLoading={dailyRewards.status === "loading"}
      loopersLoading={loopers.status === "loading"}
      rewardRetry={
        <MetricRetry state={dailyRewards} label="daily reward pool" />
      }
      loopersRetry={<MetricRetry state={loopers} label="registered count" />}
    >
      {!isConnected ? (
        <button
          type="button"
          className="p-button"
          onClick={openConnectModal}
          disabled={!openConnectModal}
        >
          <LuWallet aria-hidden="true" /> Connect wallet
        </button>
      ) : retry && !action.isPending ? (
        <button type="button" className="p-button secondary" onClick={retry}>
          Retry period check
        </button>
      ) : loop.eligibilityProvider === "rwagmi" ? (
        <RwagmiTokenEligibility
          compact
          variant="action"
          actionPending={action.isPending}
          preserveAction={[
            "claimed",
            "entered",
            "active",
            "unavailable",
          ].includes(action.status)}
        >
          {claimAction}
        </RwagmiTokenEligibility>
      ) : (
        claimAction
      )}
    </LoopClaimLayout>
  )
}

function useClaimConfirmation(status: LoopActionViewModel["status"]) {
  const previousStatus = useRef(status)
  const [justClaimed, setJustClaimed] = useState(false)

  useEffect(() => {
    const confirmedNow =
      status === "claimed" &&
      ["claimable", "claiming"].includes(previousStatus.current)
    previousStatus.current = status
    setJustClaimed(confirmedNow)
    if (!confirmedNow) return
    const timer = setTimeout(() => setJustClaimed(false), claimConfirmationMs)
    return () => clearTimeout(timer)
  }, [status])

  return justClaimed
}

function sectionData<T>(state: SectionState<T>): T | undefined {
  return state.status === "ready" || state.status === "refreshing"
    ? state.data
    : undefined
}

function MetricRetry<T>({
  state,
  label,
}: {
  state: SectionState<T>
  label: string
}) {
  if (state.status !== "error") return null
  return (
    <button
      type="button"
      className="p-loop-metric-retry"
      onClick={state.retry}
      title={state.message}
      aria-label={`Retry ${label}`}
      disabled={!state.retry}
    >
      Retry
    </button>
  )
}

function useClaimPeriod(
  period: LoopPeriodViewData | undefined,
  refresh: () => Promise<void>
) {
  const [now, setNow] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState<bigint>()
  const boundary = period?.nextPeriodStart
  const current = useRef({ period, refresh })
  useEffect(() => {
    current.current = { period, refresh }
  }, [period, refresh])
  useEffect(() => {
    setFailed(undefined)
    if (boundary == null) return
    let stop: (() => void) | undefined
    const tick = () => {
      const time = Date.now()
      setNow(time)
      if (BigInt(Math.floor(time / 1000)) < boundary) return
      clearInterval(timer)
      stop = pollPeriodBoundary(
        async () => {
          const { period, refresh } = current.current
          if (period?.checkPeriod) return period.checkPeriod()
          await (period?.onCountdownComplete ?? refresh)()
          return true
        },
        () => setFailed(boundary)
      )
    }
    const timer = setInterval(tick, 1000)
    tick()
    return () => {
      clearInterval(timer)
      stop?.()
    }
  }, [boundary, attempt])
  return {
    timing: claimCountdown(boundary, now),
    retry:
      boundary != null && failed === boundary
        ? () => {
            setFailed(undefined)
            setAttempt((n) => n + 1)
          }
        : undefined,
  }
}

export function claimCountdown(
  nextPeriodStart: bigint | undefined,
  now: number
) {
  if (!now || nextPeriodStart == null) return undefined
  const seconds = Math.max(0, Number(nextPeriodStart) - Math.floor(now / 1000))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  return [hours, minutes, seconds % 60]
    .map((value) => String(value).padStart(2, "0"))
    .join(":")
}
