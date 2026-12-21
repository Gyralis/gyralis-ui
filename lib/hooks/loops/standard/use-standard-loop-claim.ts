"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import type { LoopEligibilityProvider } from "@/data/loops-data"
import { useQueryClient } from "@tanstack/react-query"
import { isAddress, parseAbi, zeroAddress, type Address } from "viem"
import {
  useAccount,
  useChainId,
  useReadContract,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi"

import {
  BLOCKSCOUT_TRANSACTION_LABEL,
  getBlockscoutTransactionUrl,
} from "@/lib/blockscout"
import {
  getLoopContractAbi,
  loopContractMethods,
} from "@/lib/contracts/loop-contracts"
import { useRequirementsAction } from "@/lib/hooks/loops/use-loop-requirements"
import { isWalletRejection } from "@/lib/loops/claim-errors"
import type { LoopActionConfirmation } from "@/lib/loops/loop-action-confirmation"
import { getSavedRwagmiToken } from "@/lib/loops/rwagmi-token-store"
import {
  deriveStandardLoopClaimStatus,
  normalizeStandardLoopClaimerStatus,
  StandardLoopPhase,
  type StandardLoopSubmissionStage,
} from "@/lib/loops/standard-loop-state"
import {
  getClaimedTokenTitle,
  getConfirmationDelayedToast,
  getRevertedTransactionToast,
} from "@/lib/transaction-toast-messages"
import { useToast } from "@/components/ui/use-toast"

import {
  cacheConfirmedRegistration,
  useStandardLoopWalletRegistration,
} from "./use-standard-loop-wallet-registration"

const ELIGIBILITY_ENDPOINTS: Record<LoopEligibilityProvider, string> = {
  gardens: "/api/gardens",
  blockscout: "/api/blockscout",
  gyralis: "/api/gyralis",
  rwagmi: "/api/rwagmi/register",
}

const PASSPORT_SCORE_REQUIRED_CODE = "PASSPORT_SCORE_REQUIRED"
const PROVIDER_ELIGIBILITY_REQUIRED_CODE = "PROVIDER_ELIGIBILITY_REQUIRED"
const CLAIMS_REQUIRED_CODE = "CLAIMS_REQUIRED"
const USER_PHASE_ABI = parseAbi([
  "function getUserPhase(address user) view returns (uint8)",
])

type PendingAction = "enter" | "claim"

interface UseStandardLoopClaimParams {
  address: Address
  chainId: number
  currentPeriod?: bigint
  eligibilityProvider: LoopEligibilityProvider
  onConfirmed?: (confirmation: LoopActionConfirmation) => void | Promise<void>
  onClaimConfirmed?: (
    confirmation: LoopActionConfirmation
  ) => void | Promise<void>
  onActionConfirmed?: (
    confirmation: LoopActionConfirmation
  ) => void | Promise<void>
  tokenDecimals?: number
  tokenSymbol?: string
}

function getPassportScoreRequiredMessage(error?: string) {
  const minScore = error?.match(/at least\s+(\d+(?:\.\d+)?)/i)?.[1]

  return minScore
    ? `This loop requires a Human Passport score of ${minScore}+.`
    : "This loop requires a higher Human Passport score."
}

function getProviderEligibilityMessage(provider: LoopEligibilityProvider) {
  switch (provider) {
    case "blockscout":
      return "Redeem the Gyralis offer in Blockscout Merits to enter this loop."
    case "gardens":
      return "Join the Gardens community required by this loop to enter."
    case "gyralis":
      return "Complete 50 claims in Gyralis to enter this loop."
    case "rwagmi":
      return "Connect the wallet that created your RWAGMI token to enter this loop."
  }
}

export function useStandardLoopClaim({
  address,
  chainId,
  currentPeriod,
  eligibilityProvider,
  onConfirmed,
  onClaimConfirmed,
  onActionConfirmed,
  tokenDecimals,
  tokenSymbol,
}: UseStandardLoopClaimParams) {
  const queryClient = useQueryClient()
  const [rwagmiEntryScope, setRwagmiEntryScope] = useState<string>()
  const [lastClaimedAmount, setLastClaimedAmount] = useState<bigint>()
  const [pendingAction, setPendingAction] = useState<PendingAction>("enter")
  const [submissionStage, setSubmissionStage] =
    useState<StandardLoopSubmissionStage>("idle")
  const [txHash, setTxHash] = useState<`0x${string}`>()
  const [confirmedClaimScope, setConfirmedClaimScope] = useState<string>()
  const { address: connectedAccount } = useAccount()
  const claimScope = `${chainId}:${address.toLowerCase()}:${
    connectedAccount?.toLowerCase() ?? ""
  }:${currentPeriod?.toString() ?? ""}`
  const hasConfirmedClaim = confirmedClaimScope === claimScope
  const currentChainId = useChainId()
  const { toast } = useToast()
  const requirements = useRequirementsAction(chainId, address)
  const { writeContractAsync } = useWriteContract()
  const abi = useMemo(() => getLoopContractAbi(chainId, "loop"), [chainId])
  const validAddress = isAddress(address)
  const hasClaimPeriod = currentPeriod != null && currentPeriod > 0n
  const usesUserPhase = eligibilityProvider === "rwagmi"

  const claimerStatusQuery = useReadContract({
    address,
    abi,
    functionName: loopContractMethods.loop.getClaimerStatus,
    args: [connectedAccount ?? zeroAddress],
    chainId,
    // The getter has no period argument, but its result changes each period.
    // Share it across cards for this period without reusing last period's flags.
    scopeKey: currentPeriod?.toString(),
    query: {
      enabled: validAddress && Boolean(connectedAccount) && hasClaimPeriod,
      staleTime: 10_000,
      refetchOnWindowFocus: false,
    },
  })
  const userPhaseQuery = useReadContract({
    address,
    abi: USER_PHASE_ABI,
    functionName: "getUserPhase",
    args: [connectedAccount ?? zeroAddress],
    chainId,
    scopeKey: currentPeriod?.toString(),
    query: {
      enabled:
        validAddress &&
        Boolean(connectedAccount) &&
        usesUserPhase &&
        hasClaimPeriod,
      staleTime: 10_000,
      refetchOnWindowFocus: false,
    },
  })
  const userPhase = userPhaseQuery.data
  const claimerStatus = claimerStatusQuery.data as
    | readonly [boolean, boolean]
    | undefined
  const normalizedStatus = normalizeStandardLoopClaimerStatus({
    claimerStatus,
    currentPeriod,
  })
  const isRegistered = usesUserPhase
    ? userPhase === StandardLoopPhase.Claimable
    : normalizedStatus.isRegistered
  // Cooldown can coexist with a completed current-period claim. Period zero's
  // default latestClaimPeriod is zero, so its boolean alone is not a real claim.
  const hasClaimed =
    hasConfirmedClaim ||
    (usesUserPhase
      ? (currentPeriod != null &&
          currentPeriod > 0n &&
          Boolean(claimerStatus?.[1])) ||
        userPhase === StandardLoopPhase.Claimed
      : normalizedStatus.hasClaimed)
  // Legacy status getters only describe the current period. Look ahead only
  // when that read cannot establish a claim or a completed claim.
  const needsRegistrationLookup =
    !usesUserPhase &&
    claimerStatus != null &&
    !claimerStatusQuery.error &&
    !isRegistered &&
    !hasClaimed
  const registration = useStandardLoopWalletRegistration({
    address,
    chainId,
    currentPeriod,
    user: connectedAccount,
    enabled: needsRegistrationLookup,
  })
  const payoutQuery = useReadContract({
    address,
    abi,
    functionName: loopContractMethods.loop.getPeriodIndividualPayout,
    args: [currentPeriod ?? 0n],
    account: connectedAccount,
    chainId,
    query: {
      enabled:
        validAddress &&
        Boolean(connectedAccount) &&
        hasClaimPeriod &&
        isRegistered &&
        !hasClaimed,
      staleTime: 10_000,
      refetchOnWindowFocus: false,
    },
  })
  const receipt = useWaitForTransactionReceipt({
    hash: txHash,
    chainId,
    query: { enabled: Boolean(txHash) },
  })
  const refetchClaimerStatus = claimerStatusQuery.refetch
  const refetchUserPhase = userPhaseQuery.refetch
  const refetchPayout = payoutQuery.refetch
  const refetchRegistration = registration.refetch
  const refreshAccountState = useCallback(async () => {
    if (!hasClaimPeriod) return
    if (usesUserPhase) {
      const [statusResult, phaseResult] = await Promise.all([
        refetchClaimerStatus(),
        refetchUserPhase(),
      ])
      const freshStatus = statusResult.data as
        | readonly [boolean, boolean]
        | undefined
      if (
        !statusResult.isError &&
        !freshStatus?.[1] &&
        !phaseResult.isError &&
        phaseResult.data === StandardLoopPhase.Claimable
      ) {
        await refetchPayout()
      }
      return
    }
    const result = await refetchClaimerStatus()
    const freshStatus = result.data as readonly [boolean, boolean] | undefined
    if (!result.isError && freshStatus?.[0] && !freshStatus[1]) {
      await refetchPayout()
    } else if (
      !result.isError &&
      freshStatus &&
      !freshStatus[0] &&
      !freshStatus[1]
    ) {
      await refetchRegistration()
    }
  }, [
    hasClaimPeriod,
    refetchClaimerStatus,
    refetchPayout,
    refetchRegistration,
    refetchUserPhase,
    usesUserPhase,
  ])
  const refetch = refreshAccountState
  const claimableAmount =
    typeof payoutQuery.data === "bigint" ? payoutQuery.data : 0n
  const isClaimable = usesUserPhase
    ? !hasClaimed && userPhase === StandardLoopPhase.Claimable
    : isRegistered && !hasClaimed && claimableAmount > 0n
  const registeredForNextPeriod = usesUserPhase
    ? rwagmiEntryScope === claimScope ||
      userPhase === StandardLoopPhase.Cooldown
    : registration.registeredForNextPeriod
  const isEntered =
    (registeredForNextPeriod && (!usesUserPhase || claimerStatus != null)) ||
    (isRegistered && !hasClaimed && !isClaimable)
  const isLoading = Boolean(
    connectedAccount &&
      (currentPeriod == null ||
        claimerStatusQuery.isLoading ||
        (needsRegistrationLookup && registration.isLoading) ||
        (usesUserPhase && !hasClaimed && userPhaseQuery.isLoading) ||
        (isRegistered && !hasClaimed && payoutQuery.isLoading))
  )
  const error =
    claimerStatusQuery.error ??
    (usesUserPhase && !hasClaimed ? userPhaseQuery.error : undefined) ??
    (isRegistered && !hasClaimed ? payoutQuery.error : undefined) ??
    (needsRegistrationLookup ? registration.error : undefined)
  const status = deriveStandardLoopClaimStatus({
    hasClaimed,
    hasError: Boolean(error) && !hasConfirmedClaim,
    isClaimable,
    isEntered,
    isLoading,
  })
  const isConfirming = Boolean(txHash)
  const isPending = submissionStage !== "idle" || isConfirming
  const wrongNetwork = currentChainId !== chainId
  const transactionUrl = getBlockscoutTransactionUrl(chainId, txHash)
  const receiptStatus = receipt.data?.status
  const receiptBlockNumber = receipt.data?.blockNumber
  const receiptLogs = receipt.data?.logs

  useEffect(() => {
    setRwagmiEntryScope(undefined)
    setLastClaimedAmount(undefined)
    setPendingAction("enter")
    setSubmissionStage("idle")
    setTxHash(undefined)
  }, [address, chainId, connectedAccount, currentPeriod])

  useEffect(() => {
    if (
      !receipt.isSuccess ||
      !receiptStatus ||
      !txHash ||
      receiptBlockNumber == null
    )
      return

    const confirmedAction = pendingAction
    const claimedAmount = claimableAmount
    const completedTransactionUrl = transactionUrl
    setTxHash(undefined)

    if (receiptStatus === "reverted") {
      toast({
        ...getRevertedTransactionToast(confirmedAction),
        link: completedTransactionUrl
          ? {
              href: completedTransactionUrl,
              label: BLOCKSCOUT_TRANSACTION_LABEL,
            }
          : undefined,
      })
      return
    }

    const registrationConfirmed =
      usesUserPhase ||
      cacheConfirmedRegistration(
        queryClient,
        { address, chainId, currentPeriod, user: connectedAccount },
        { status: receiptStatus, logs: receiptLogs }
      )
    if (usesUserPhase) setRwagmiEntryScope(claimScope)

    void onActionConfirmed?.({
      action: confirmedAction,
      chainId,
      transactionHash: txHash,
      blockNumber: receiptBlockNumber,
      logs: receiptLogs,
    })
    if (confirmedAction === "claim") {
      void onClaimConfirmed?.({
        action: confirmedAction,
        chainId,
        transactionHash: txHash,
        blockNumber: receiptBlockNumber,
        logs: receiptLogs,
      })
    }

    if (confirmedAction === "claim") {
      setLastClaimedAmount(claimedAmount)
      // A successful receipt proves the claim even if the RPC's next read lags.
      // Scope this to the wallet, Loop, chain, and period so it cannot leak.
      setConfirmedClaimScope(claimScope)
    }

    toast({
      title:
        confirmedAction === "claim"
          ? getClaimedTokenTitle({
              amount: claimedAmount,
              decimals: tokenDecimals,
              symbol: tokenSymbol,
            })
          : registrationConfirmed
          ? "Entered the Loop"
          : "Transaction confirmed",
      description: registrationConfirmed
        ? "You’re registered for the next claim period."
        : "Registration for the next claim period is still unverified.",
      type: "success",
      link: transactionUrl
        ? { href: transactionUrl, label: BLOCKSCOUT_TRANSACTION_LABEL }
        : undefined,
    })

    void refreshAccountState().finally(() => {
      void onConfirmed?.({
        action: confirmedAction,
        chainId,
        transactionHash: txHash,
        blockNumber: receiptBlockNumber,
      })
    })
  }, [
    address,
    chainId,
    claimScope,
    claimableAmount,
    connectedAccount,
    currentPeriod,
    onConfirmed,
    onClaimConfirmed,
    onActionConfirmed,
    pendingAction,
    queryClient,
    refreshAccountState,
    receipt.isSuccess,
    receiptStatus,
    receiptBlockNumber,
    receiptLogs,
    toast,
    tokenDecimals,
    tokenSymbol,
    transactionUrl,
    txHash,
    usesUserPhase,
  ])

  useEffect(() => {
    if (!receipt.isError || !txHash) return

    const delayedTransactionUrl = transactionUrl
    setTxHash(undefined)
    toast({
      ...getConfirmationDelayedToast(),
      link: delayedTransactionUrl
        ? {
            href: delayedTransactionUrl,
            label: BLOCKSCOUT_TRANSACTION_LABEL,
          }
        : undefined,
    })
  }, [receipt.isError, toast, transactionUrl, txHash])

  const execute = async () => {
    if (isPending) return
    if (!connectedAccount) return
    if (currentPeriod === 0n) return

    if (!validAddress) {
      toast({
        title: "Loop config error",
        description: "Loop address is missing or invalid.",
        type: "error",
      })
      return
    }

    const rwagmiToken =
      eligibilityProvider === "rwagmi"
        ? getSavedRwagmiToken(connectedAccount)
        : undefined
    if (eligibilityProvider === "rwagmi" && !rwagmiToken) {
      toast({
        title: "Add your RWAGMI token",
        description:
          "Select Set up RWAGMI on the Loop card before registering.",
        link: requirements,
        type: "info",
      })
      return
    }

    if (hasClaimed) {
      toast({
        title: "Already claimed",
        description: "You already claimed in this period.",
        type: "info",
      })
      return
    }

    if (!isClaimable && (registeredForNextPeriod || isLoading || error)) return

    const action: PendingAction = isClaimable ? "claim" : "enter"
    setPendingAction(action)
    setSubmissionStage("checkingEligibility")

    try {
      const response = await fetch(ELIGIBILITY_ENDPOINTS[eligibilityProvider], {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userAddress: connectedAccount,
          loopAddress: address,
          chainId,
          ...(rwagmiToken ? { tokenAddress: rwagmiToken } : {}),
        }),
      })
      const payload = (await response.json()) as {
        claimsRemaining?: number
        code?: string
        error?: string
        signature?: `0x${string}`
        success?: boolean
      }

      if (!response.ok || !payload.success || !payload.signature) {
        if (payload.code === PASSPORT_SCORE_REQUIRED_CODE) {
          toast({
            title: "Passport score too low",
            description: getPassportScoreRequiredMessage(payload.error),
            link: requirements,
            type: "warning",
          })
          return
        }

        if (payload.code === CLAIMS_REQUIRED_CODE) {
          const remaining = payload.claimsRemaining
          toast({
            title: "More claims required",
            link: requirements,
            description:
              typeof remaining === "number"
                ? `${remaining} more ${
                    remaining === 1 ? "claim is" : "claims are"
                  } required to enter this loop.`
                : "Complete 50 claims in Gyralis to enter this loop.",
            type: "warning",
          })
          return
        }

        if (
          payload.code === PROVIDER_ELIGIBILITY_REQUIRED_CODE ||
          payload.code === "TOKEN_NOT_FOUND"
        ) {
          toast({
            title: "Not eligible yet",
            description:
              payload.code === "TOKEN_NOT_FOUND"
                ? "Check that the token address matches your RWAGMI launch."
                : getProviderEligibilityMessage(eligibilityProvider),
            type: "warning",
            link: requirements ?? {
              href: "/eligibilities",
              label: "How to enter",
            },
          })
          return
        }

        throw new Error(payload.error ?? "Eligibility check failed")
      }

      setSubmissionStage("awaitingWallet")
      if (
        eligibilityProvider === "rwagmi" &&
        getSavedRwagmiToken(connectedAccount) !== rwagmiToken
      ) {
        throw new Error(
          "The saved token changed. Check the new token before registering."
        )
      }
      const hash = await writeContractAsync({
        ...(eligibilityProvider === "rwagmi"
          ? { account: connectedAccount }
          : {}),
        address,
        abi,
        functionName: loopContractMethods.loop.claimAndRegister,
        args: [payload.signature],
        chainId,
      })
      setTxHash(hash)
    } catch (error) {
      const cancelled = isWalletRejection(error)
      toast({
        title: cancelled
          ? action === "claim"
            ? "Claim cancelled"
            : "Entry cancelled"
          : action === "claim"
          ? "Claim failed"
          : "Entry failed",
        description:
          action === "claim"
            ? "No rewards were claimed. Try again."
            : "Your entry was not confirmed. Try again.",
        type: "error",
      })
    } finally {
      setSubmissionStage("idle")
    }
  }

  return {
    claimableAmount,
    error,
    execute,
    isConfirming,
    isPending,
    lastClaimedAmount,
    pendingAction,
    registeredForNextPeriod,
    refetch,
    status,
    submissionStage,
    transactionUrl,
    wrongNetwork,
  }
}
