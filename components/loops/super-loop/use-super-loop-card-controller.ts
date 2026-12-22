"use client"

import { useCallback, useMemo } from "react"
import type { LoopCardData } from "@/data/loops-data"
import { isAddress } from "viem"
import { useAccount } from "wagmi"

import { formatMonthlyIncoming } from "@/lib/hooks/app/use-flowing-balance"
import { useLoopTokenBalance } from "@/lib/hooks/app/use-loop-token-balance"
import { useRefreshLatestActivityAfterAction } from "@/lib/hooks/app/use-refresh-latest-activity-after-claim"
import { useRefreshTotalClaimsAfterClaim } from "@/lib/hooks/app/use-refresh-total-claims-after-claim"
import { useSyncProfileAfterClaim } from "@/lib/hooks/app/use-sync-profile-after-claim"
import { useSuperLoopClaim } from "@/lib/hooks/loops/super/use-super-loop-claim"
import { useSuperLoopParticipation } from "@/lib/hooks/loops/super/use-super-loop-participation"
import { useSuperLoopSettings } from "@/lib/hooks/loops/super/use-super-loop-settings"
import { useSuperLoopStatus } from "@/lib/hooks/loops/super/use-super-loop-status"
import {
  formatDailyRewardAmount,
  type DailyRewardEstimate,
} from "@/lib/loops/daily-reward"
import type { LoopActionConfirmation } from "@/lib/loops/loop-action-confirmation"
import {
  calculateSuperLoopEstimatedPeriodPayout,
  getSuperLoopRewardTooltip,
  getSuperLoopRewardValue,
  resolveSuperLoopIndividualPeriodPayout,
  superLoopRewardShowsToken,
} from "@/lib/loops/super-loop-rewards"
import {
  deriveSuperLoopClaimStatus,
  getSuperLoopActionLabel,
  getSuperLoopActionPresentation,
  getSuperLoopActionTooltip,
  getSuperLoopTimerTitle,
  reconcileSuperLoopConfirmedStatus,
} from "@/lib/loops/super-loop-status"
import {
  formatTokenAmount,
  TOKEN_AMOUNT_FORMATS,
} from "@/lib/utils/token-amount"
import { createLoopSectionState } from "@/components/loops/sections/create-loop-section-state"
import type {
  LoopActionStatus,
  LoopActionViewModel,
  LoopDistributionViewData,
  LoopPeriodViewData,
  SectionState,
} from "@/components/loops/sections/loop-section-types"
import type { LoopersViewData } from "@/components/loops/sections/loopers-section"

export function useSuperLoopCardController(loop: LoopCardData) {
  const refreshTotalClaimsAfterClaim = useRefreshTotalClaimsAfterClaim()
  const { address: account } = useAccount()
  const address = loop.address
  const validAddress = Boolean(address && isAddress(address))
  const configError = validAddress
    ? undefined
    : new Error("Loop address is missing or invalid")
  const statusReads = useSuperLoopStatus({
    address,
    chainId: loop.chainId,
    user: account,
  })
  const settings = useSuperLoopSettings({
    address,
    chainId: loop.chainId,
  })
  const balance = useLoopTokenBalance({
    address,
    chainId: loop.chainId,
    contractType: "superLoop",
    enabled: Boolean(address && settings.data?.token),
    payoutToken: loop.payoutToken,
    token: settings.data?.token,
  })
  const participation = useSuperLoopParticipation({
    address,
    chainId: loop.chainId,
    enabled: validAddress,
  })
  const refreshLatestActivityAfterAction = useRefreshLatestActivityAfterAction(
    balance.data?.decimals
  )
  const refetchBalance = balance.refetch
  const refetchParticipation = participation.refetch
  const refetchSettings = settings.refetch
  const refetchStatus = statusReads.refetch
  const retryDistribution = useCallback(() => {
    void Promise.allSettled([refetchSettings(), refetchBalance()])
  }, [refetchBalance, refetchSettings])
  const retryPeriod = useCallback(() => {
    void Promise.allSettled([refetchSettings(), refetchStatus()])
  }, [refetchSettings, refetchStatus])
  const retryParticipation = useCallback(() => {
    void refetchParticipation()
  }, [refetchParticipation])
  const refreshAfterAction = useCallback(async () => {
    await Promise.allSettled([refetchParticipation(), refetchStatus()])
  }, [refetchParticipation, refetchStatus])
  const refreshCardData = useCallback(async () => {
    await Promise.allSettled([
      refetchParticipation(),
      refetchStatus(),
      refetchSettings(),
      refetchBalance(),
    ])
  }, [refetchBalance, refetchParticipation, refetchSettings, refetchStatus])
  const claimerStatus = statusReads.data.claimerStatus
  const claimableAmount = statusReads.data.owed?.total ?? 0n
  const derivedStatus = deriveSuperLoopClaimStatus({
    accountConnected: Boolean(account),
    claimerStatus,
    hasError: statusReads.isError,
    isClaimable: statusReads.data.isClaimable,
    isLoading: statusReads.isLoading,
    userPhase: statusReads.data.userPhase,
  })
  const syncProfileAfterClaim = useSyncProfileAfterClaim({
    contractAddress: address,
    loopId: loop.id,
    periodNumber: statusReads.data.currentPeriod,
  })
  const handleClaimConfirmed = useCallback(
    async (confirmation: LoopActionConfirmation) => {
      await Promise.allSettled([
        refreshTotalClaimsAfterClaim(confirmation),
        syncProfileAfterClaim(confirmation),
      ])
    },
    [refreshTotalClaimsAfterClaim, syncProfileAfterClaim]
  )
  const claim = useSuperLoopClaim({
    address,
    chainId: loop.chainId,
    claimableAmount,
    currentPeriod: statusReads.data.currentPeriod,
    eligibilityProvider: loop.eligibilityProvider,
    hasClaimed: Boolean(claimerStatus?.hasClaimed),
    isClaimable: statusReads.data.isClaimable === true,
    onClaimConfirmed: handleClaimConfirmed,
    onActionConfirmed: refreshLatestActivityAfterAction,
    onConfirmed: refreshAfterAction,
    tokenDecimals: balance.data?.decimals,
    tokenSymbol: balance.data?.payoutSymbol,
  })
  const status = reconcileSuperLoopConfirmedStatus({
    confirmedAction: claim.confirmedAction,
    currentPeriod: statusReads.data.currentPeriod,
    status: derivedStatus,
  })
  const fundingUnavailable =
    balance.data?.flowRateError === false &&
    statusReads.data.owed != null &&
    (balance.data.flowRatePerSecond ?? 0n) <= 0n &&
    claimableAmount <= 0n
  const accumulatingUsers = participation.data?.registeredCount
  const calculatedPeriodPayout = calculateSuperLoopEstimatedPeriodPayout({
    accumulatingUsers,
    flowRatePerSecond: balance.data?.flowRatePerSecond,
    periodLengthSeconds: settings.data?.periodLength,
  })
  const hasConfirmedEntry =
    status === "entered" && claim.confirmedAction?.action === "enter"
  const isRegistrationLoading =
    Boolean(account) &&
    claimerStatus == null &&
    !hasConfirmedEntry &&
    statusReads.isLoading &&
    !statusReads.isError
  const userIsRegistered =
    claimerStatus?.isRegistered === true || hasConfirmedEntry
  const estimatedPeriodPayout = resolveSuperLoopIndividualPeriodPayout({
    estimatedPeriodPayout: calculatedPeriodPayout,
    isRegistered: userIsRegistered,
    isRegistrationLoading,
  })
  const estimatedPeriodPayoutIsLoading =
    isRegistrationLoading ||
    (userIsRegistered &&
      calculatedPeriodPayout == null &&
      participation.isLoading &&
      !participation.isError &&
      !statusReads.isError)
  const estimatedPeriodPayoutLabel =
    balance.data && estimatedPeriodPayout != null && estimatedPeriodPayout > 0n
      ? formatTokenAmount(estimatedPeriodPayout, {
          decimals: balance.data.decimals,
          ...TOKEN_AMOUNT_FORMATS.estimate,
          symbol: balance.data.payoutSymbol,
        })
      : undefined
  const claimableRewardValue =
    balance.data && claimableAmount > 0n
      ? formatTokenAmount(claimableAmount, {
          decimals: balance.data.decimals,
          ...TOKEN_AMOUNT_FORMATS.claim,
        })
      : undefined
  const claimableRewardLabel =
    balance.data && claimableRewardValue
      ? `${claimableRewardValue} ${balance.data.payoutSymbol}`
      : undefined
  const claimedRewardAmount =
    status === "claimed"
      ? claim.lastClaimedAmount ??
        statusReads.data.previousPeriodPayout ??
        claimableAmount
      : undefined
  const claimedRewardValue =
    balance.data && claimedRewardAmount != null
      ? formatTokenAmount(claimedRewardAmount, {
          decimals: balance.data.decimals,
          ...TOKEN_AMOUNT_FORMATS.claim,
        })
      : undefined
  const rewardsTooltip = getSuperLoopRewardTooltip({
    claimableRewardLabel,
    estimatedPeriodPayoutLabel,
    isEstimateLoading: estimatedPeriodPayoutIsLoading,
    status,
  })
  const displayedAmount =
    status === "claimed" ? claimedRewardAmount ?? 0n : claimableAmount
  const amountLabel =
    balance.data && displayedAmount > 0n
      ? formatTokenAmount(displayedAmount, {
          decimals: balance.data.decimals,
          ...TOKEN_AMOUNT_FORMATS.claim,
          symbol: balance.data.payoutSymbol,
        })
      : undefined
  const actionStatus: LoopActionStatus = fundingUnavailable
    ? "unavailable"
    : claim.isPending
    ? claim.pendingAction === "claim"
      ? "claiming"
      : "entering"
    : status
  const action: LoopActionViewModel = {
    status: actionStatus,
    label: fundingUnavailable
      ? "No rewards available"
      : getSuperLoopActionLabel({
          amountLabel,
          isConfirming: claim.isConfirming,
          pendingAction: claim.pendingAction,
          status,
          submissionStage: claim.submissionStage,
        }),
    amountLabel,
    disabled:
      fundingUnavailable ||
      (!claim.wrongNetwork &&
        (claim.isPending ||
          !validAddress ||
          ["checking", "entered", "active", "claimed"].includes(status))),
    isPending: claim.isPending,
    progress: claim.isPending
      ? {
          stage:
            claim.submissionStage !== "idle"
              ? claim.submissionStage
              : "confirming",
          transactionUrl: claim.transactionUrl,
        }
      : undefined,
    presentation: fundingUnavailable
      ? "neutral"
      : getSuperLoopActionPresentation({
          isPending: claim.isPending,
          status,
          wrongNetwork: claim.wrongNetwork,
        }),
    tooltip: fundingUnavailable
      ? {
          title: "Rewards paused",
          description:
            "This SuperLoop has no incoming funding and no rewards available to claim.",
        }
      : getSuperLoopActionTooltip(status),
    execute: status === "error" ? refetchStatus : claim.execute,
  }

  const distribution = useMemo<SectionState<LoopDistributionViewData>>(() => {
    const data =
      settings.data && balance.data
        ? {
            animation:
              status === "active" &&
              estimatedPeriodPayout != null &&
              statusReads.data.currentPeriod != null
                ? {
                    enabled: true,
                    estimatedPeriodPayout,
                    periodLengthSeconds: settings.data.periodLength,
                    periodStartSeconds:
                      settings.data.firstPeriodStart +
                      settings.data.periodLength *
                        statusReads.data.currentPeriod,
                    tokenDecimals: balance.data.decimals,
                  }
                : undefined,
            balanceDetail: balance.data.flowRateError
              ? "Unavailable"
              : formatMonthlyIncoming({
                  flowRatePerSecond: balance.data.flowRatePerSecond,
                  decimals: balance.data.decimals,
                  maximumFractionDigits: 2,
                  symbol: balance.data.symbol,
                }),
            balanceDetailLabel: "Inflow",
            detail: superLoopRewardShowsToken(status)
              ? balance.data.payoutSymbol
              : undefined,
            isLoading: estimatedPeriodPayoutIsLoading,
            labelDetail: fundingUnavailable ? "Paused" : undefined,
            tooltip: fundingUnavailable
              ? "This SuperLoop is paused because its inflow is currently 0."
              : rewardsTooltip,
            value: getSuperLoopRewardValue({
              claimableRewardValue,
              claimedRewardValue,
              status,
            }),
            valueMuted: status === "claimed" || fundingUnavailable,
          }
        : undefined
    const error = !settings.data ? settings.error ?? configError : balance.error

    return createLoopSectionState({
      data,
      error,
      errorMessage: "Failed to fetch SuperLoop rewards",
      isFetching: settings.isFetching || balance.isFetching,
      loadingMessage: "Loading rewards...",
      retry: retryDistribution,
    })
  }, [
    balance.data,
    balance.error,
    balance.isFetching,
    accumulatingUsers,
    calculatedPeriodPayout,
    claimableRewardValue,
    claimedRewardValue,
    configError,
    estimatedPeriodPayout,
    estimatedPeriodPayoutLabel,
    estimatedPeriodPayoutIsLoading,
    participation.isError,
    participation.isLoading,
    retryDistribution,
    rewardsTooltip,
    settings.data,
    settings.error,
    settings.isFetching,
    status,
    fundingUnavailable,
    statusReads.data.currentPeriod,
  ])

  const period = useMemo<SectionState<LoopPeriodViewData>>(() => {
    const currentPeriod = statusReads.data.currentPeriod
    const data =
      settings.data && currentPeriod != null
        ? {
            nextPeriodStart:
              settings.data.firstPeriodStart +
              settings.data.periodLength * (currentPeriod + 1n),
            checkPeriod: async () => {
              const result = await statusReads.refetchCurrentPeriod({
                cancelRefetch: false,
              })
              if (
                result.isError ||
                typeof result.data !== "bigint" ||
                result.data <= currentPeriod
              )
                return false
              void refreshCardData()
              return true
            },
            onCountdownComplete: refreshCardData,
            timerTitle: getSuperLoopTimerTitle(status),
          }
        : undefined
    const error = !settings.data
      ? settings.error ?? configError
      : statusReads.errors.currentPeriod

    return createLoopSectionState({
      data,
      error,
      errorMessage: "Failed to fetch SuperLoop period",
      isFetching: settings.isFetching || statusReads.isFetching,
      loadingMessage: "Loading period...",
      retry: retryPeriod,
    })
  }, [
    configError,
    refreshCardData,
    statusReads.refetchCurrentPeriod,
    retryPeriod,
    settings.data,
    settings.error,
    settings.isFetching,
    status,
    statusReads.data.currentPeriod,
    statusReads.errors.currentPeriod,
    statusReads.isFetching,
  ])

  const loopers = useMemo<SectionState<LoopersViewData>>(() => {
    return createLoopSectionState({
      data: participation.data,
      error: configError ?? participation.error,
      errorMessage: "Failed to fetch SuperLoop participation",
      isFetching: participation.isFetching,
      loadingMessage: "Loading Loopers...",
      retry: retryParticipation,
    })
  }, [
    configError,
    participation.data,
    participation.error,
    participation.isFetching,
    retryParticipation,
  ])

  const dailyRewards = createLoopSectionState<DailyRewardEstimate>({
    data:
      balance.data && balance.data.flowRatePerSecond != null
        ? {
            value: formatDailyRewardAmount({
              flowRatePerSecond: balance.data.flowRatePerSecond,
              decimals: balance.data.decimals,
            }),
            symbol: balance.data.payoutSymbol,
          }
        : undefined,
    error: configError ?? balance.error,
    errorMessage: "Daily rewards could not be loaded",
    isFetching: balance.isFetching,
    retry: refetchBalance,
  })

  return {
    action,
    dailyRewards,
    distribution,
    error:
      statusReads.error ??
      settings.error ??
      balance.error ??
      participation.error ??
      configError,
    errors: {
      balance: balance.error,
      config: configError,
      participation: participation.error,
      settings: settings.error,
      status: statusReads.errors,
    },
    isError:
      statusReads.isError ||
      settings.isError ||
      balance.isError ||
      participation.isError ||
      Boolean(configError),
    isFetching:
      statusReads.isFetching ||
      settings.isFetching ||
      balance.isFetching ||
      participation.isFetching,
    isLoading:
      statusReads.isLoading ||
      settings.isLoading ||
      balance.isLoading ||
      participation.isLoading,
    loopers,
    modalRefreshKey: participation.refreshKey,
    period,
    raw: {
      account,
      balance: balance.data,
      settings: settings.data,
      ...statusReads.data,
    },
    refresh: refreshCardData,
    status,
  }
}
