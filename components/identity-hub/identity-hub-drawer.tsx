"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Image from "next/image"
import { FiExternalLink } from "react-icons/fi"
import {
  HiArrowPath,
  HiArrowRight,
  HiCheckBadge,
  HiChevronLeft,
  HiChevronRight,
  HiExclamationTriangle,
} from "react-icons/hi2"
import { PiFingerprintLight } from "react-icons/pi"
import { useAccount } from "wagmi"

import { useToast } from "@/lib/hooks/use-toast"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { useGetScore } from "@/integrations/gitcoin-passport/hooks/use-get-score"
import { useSubmitPassport } from "@/integrations/gitcoin-passport/hooks/use-submit-passport"
import { HAS_NOT_SUBMITTED_PASSPORT_YET_ERROR } from "@/integrations/gitcoin-passport/utils/constants"

type IdentityVerificationStatus =
  | "verified"
  | "action-needed"
  | "error"
  | "loading"
  | "disconnected"

type IdentityVerificationMethod = {
  id: string
  title: string
  summary: string
  status: IdentityVerificationStatus
  statusLabel?: string
  actionLabel?: string
  score?: string
  lastSubmittedAt?: string | null
  details?: string | null
  actionInProgress?: boolean
  onAction: (() => Promise<void>) | null
}

const statusClassMap: Record<IdentityVerificationStatus, string> = {
  verified: "text-primary-foreground bg-primary",
  "action-needed":
    "text-amber-700 bg-amber-100 dark:bg-amber-950 dark:text-amber-300",
  error: "text-rose-700 bg-rose-100 dark:bg-rose-950 dark:text-rose-300",
  loading: "text-sky-700 bg-sky-100 dark:bg-sky-950 dark:text-sky-300",
  disconnected:
    "text-slate-700 bg-slate-100 dark:bg-slate-900 dark:text-slate-300",
}

const statusLabelMap: Record<IdentityVerificationStatus, string> = {
  verified: "Verified",
  "action-needed": "Action needed",
  error: "Error",
  loading: "Syncing...",
  disconnected: "Connect wallet",
}

const formatScoreDate = (timestamp: string | null | undefined) => {
  if (!timestamp) return null
  const parsed = Number(timestamp)
  const normalizedTimestamp = Number.isFinite(parsed)
    ? parsed < 1_000_000_000_000
      ? parsed * 1000
      : parsed
    : Date.parse(timestamp)
  const date = new Date(normalizedTimestamp)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  }).format(date)
}

const truncateAddress = (address: string) =>
  `${address.slice(0, 8)}…${address.slice(-6)}`

const submittedPassportStorageKey = (address: string) =>
  `gyrahub:passport-submitted:${address.toLowerCase()}`

const gyraHubSteps = [
  {
    title: "Go to Human Passport",
    description:
      "Head to Human Passport app and sign in the same wallet you use in GyraHub.",
    href: "https://app.passport.xyz/",
  },
  {
    title: "Collect verification stamps",
    description:
      "Add identity and reputation proofs to grow your Passport score.",
  },
  {
    title: "Come back to Gyralis",
    description:
      "GyraHub will check your connected wallet and show the latest Passport score.",
  },
]

const IdentityHubMethodCard = ({
  method,
}: {
  method: IdentityVerificationMethod
}) => {
  const isBusy = Boolean(method.actionInProgress)

  return (
    <div className="rounded-[1.75rem] border border-border/60 bg-background/90 p-5 shadow-[0_24px_80px_rgba(15,23,42,0.08)]">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex items-center gap-3">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-background shadow-sm">
              <Image
                src="/passport-logo.svg"
                alt="Human Passport"
                width={24}
                height={24}
                className="size-6 object-contain"
              />
            </div>
            <div className="min-w-0">
              <h4 className="truncate text-base font-semibold">
                {method.title}
              </h4>
              <p className="text-sm text-muted-foreground">{method.summary}</p>
            </div>
          </div>
        </div>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold",
            statusClassMap[method.status]
          )}
        >
          {method.status === "loading" && (
            <HiArrowPath className="size-3.5 animate-spin" />
          )}
          {method.statusLabel ?? statusLabelMap[method.status]}
        </span>
      </div>

      <div className="mb-4 overflow-hidden rounded-[1.2rem] border border-border/50 bg-muted/20">
        <div>
          <div className="flex min-h-[72px] items-center justify-between gap-4 bg-background/90 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Passport score
            </p>
            {method.status === "loading" ? (
              <Skeleton className="h-10 w-24" />
            ) : (
              <span className="text-3xl font-semibold tracking-tight text-foreground">
                {method.score ?? "—"}
              </span>
            )}
          </div>
          <div className="mx-4 border-t border-border/50" />
          <div className="flex min-h-[72px] items-center justify-between gap-4 bg-background/90 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Last updated
            </p>
            {method.status === "loading" ? (
              <Skeleton className="h-5 w-32" />
            ) : (
              <p className="max-w-[220px] text-right font-medium text-foreground">
                {formatScoreDate(method.lastSubmittedAt) ?? "Not submitted yet"}
              </p>
            )}
          </div>
        </div>

        {method.details && (
          <p className="mx-4 mb-4 rounded-xl bg-background px-3 py-2.5 text-sm text-muted-foreground">
            {method.details}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2">
        {method.onAction && method.actionLabel && (
          <Button
            onClick={method.onAction}
            isLoading={isBusy}
            disabled={isBusy}
            className="w-full"
          >
            {method.actionLabel}
          </Button>
        )}
      </div>
    </div>
  )
}

export const IdentityHubDrawer = ({
  className,
  compact = false,
  trigger = "score",
}: {
  className?: string
  compact?: boolean
  trigger?: "score" | "text"
}) => {
  const { address } = useAccount()
  const [open, setOpen] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  const [sheetSide, setSheetSide] = useState<"right" | "bottom">("right")
  const [hasSubmittedPassportForAddress, setHasSubmittedPassportForAddress] =
    useState(false)
  const { toast, dismiss } = useToast()
  const drawerWidth = guideOpen ? 800 : 500

  const scoreQuery = useGetScore({
    enabled: Boolean(address) && (trigger === "score" || open),
  })
  const currentWallet = useRef(address)
  useEffect(() => {
    currentWallet.current = address
    return () => {
      currentWallet.current = undefined
    }
  }, [address])
  const { submitPassport, isLoading: isSubmittingPassport } =
    useSubmitPassport()
  const triggerScore = scoreQuery.data?.score
  const triggerScoreValue =
    triggerScore == null ? Number.NaN : Number.parseFloat(String(triggerScore))
  const hasTriggerScore =
    Number.isFinite(triggerScoreValue) &&
    (triggerScoreValue > 0 || hasSubmittedPassportForAddress)
  const triggerNeedsAttention =
    Boolean(address) && !scoreQuery.isLoading && !hasTriggerScore

  const submitPassportForScoring = useCallback(async () => {
    if (!address || isSubmittingPassport) return
    const pending = toast({ title: "Score update requested", type: "info" })
    try {
      // The refresh endpoint returns a fresh, uncached Passport score.
      const result = await submitPassport()
      if (currentWallet.current !== address) return
      try {
        localStorage.setItem(submittedPassportStorageKey(address), "true")
      } catch {
        // Blocked storage should not turn a successful fetch into a failure.
      }
      setHasSubmittedPassportForAddress(true)
      toast({
        title: "Score updated",
        description: `Human Passport score: ${Number(result.score).toFixed(2)}`,
        type: "success",
      })
    } catch (error) {
      if (currentWallet.current !== address) return
      toast({
        title: "Score update failed",
        description: error instanceof Error ? error.message : "Try again.",
        type: "error",
      })
    } finally {
      dismiss(pending)
    }
  }, [address, dismiss, isSubmittingPassport, submitPassport, toast])

  useEffect(() => {
    if (!address) {
      setHasSubmittedPassportForAddress(false)
      return
    }

    try {
      setHasSubmittedPassportForAddress(
        localStorage.getItem(submittedPassportStorageKey(address)) === "true"
      )
    } catch {
      setHasSubmittedPassportForAddress(false)
    }
  }, [address])

  useEffect(() => {
    const media = window.matchMedia("(max-width: 768px)")
    const updateSide = () => setSheetSide(media.matches ? "bottom" : "right")
    updateSide()
    media.addEventListener("change", updateSide)
    return () => media.removeEventListener("change", updateSide)
  }, [])

  const methods = useMemo<IdentityVerificationMethod[]>(() => {
    if (!address) {
      return [
        {
          id: "passport",
          title: "Human Passport",
          summary:
            "Identity reputation powered by wallet-linked verifications.",
          status: "disconnected" as const,
          statusLabel: "Connect wallet",
          details:
            "Connect your wallet to unlock GyraHub and view your Human Passport status.",
          onAction: null,
          actionInProgress: false,
        },
      ]
    }

    if (isSubmittingPassport) {
      return [
        {
          id: "passport",
          title: "Human Passport",
          summary: "Score update requested.",
          status: "loading" as const,
          statusLabel: "Updating...",
          onAction: null,
          actionInProgress: true,
          details:
            "Keep this drawer open while GyraHub requests your latest Passport score.",
        },
      ]
    }

    if (scoreQuery.isLoading || scoreQuery.isRefetching) {
      return [
        {
          id: "passport",
          title: "Human Passport",
          summary: "Fetching your latest Human Passport data.",
          status: "loading" as const,
          statusLabel: "Checking...",
          onAction: null,
          actionInProgress: true,
          details: null,
        },
      ]
    }

    if (scoreQuery.isError) {
      const errorMessage =
        scoreQuery.error instanceof Error
          ? scoreQuery.error.message
          : String(scoreQuery.error)
      if (errorMessage === HAS_NOT_SUBMITTED_PASSPORT_YET_ERROR) {
        return [
          {
            id: "passport",
            title: "Human Passport",
            summary: "Your Passport score is not available yet.",
            status: "action-needed" as const,
            statusLabel: "Ready to submit",
            details: "Request your latest Passport score for GyraHub.",
            actionLabel: "Submit wallet",
            onAction: submitPassportForScoring,
            actionInProgress: isSubmittingPassport,
          },
        ]
      }

      return [
        {
          id: "passport",
          title: "Human Passport",
          summary: "We could not load the Passport status.",
          status: "error" as const,
          details: errorMessage,
          onAction: null,
          actionInProgress: false,
        },
      ]
    }

    const score = scoreQuery.data?.score
    const scoreValue =
      score == null ? Number.NaN : Number.parseFloat(String(score))
    if (
      !Number.isFinite(scoreValue) ||
      (scoreValue <= 0 && !hasSubmittedPassportForAddress)
    ) {
      return [
        {
          id: "passport",
          title: "Human Passport",
          summary: "A score is not available yet for this wallet.",
          status: "action-needed" as const,
          statusLabel: "Need submission",
          actionLabel: "Submit wallet",
          onAction: submitPassportForScoring,
          actionInProgress: isSubmittingPassport,
          details:
            "GyraHub will request your latest score and keep this panel updated.",
        },
      ]
    }

    return [
      {
        id: "passport",
        title: "Human Passport",
        summary: "Your live Human Passport score for this connected wallet.",
        status: Number.isFinite(scoreValue) ? "verified" : "error",
        score: `${scoreValue.toFixed(2)}`,
        lastSubmittedAt: scoreQuery.data?.last_score_timestamp,
        details:
          "Refresh this score after updating your Human Passport stamps.",
        actionLabel: "Update score",
        onAction: submitPassportForScoring,
        actionInProgress: isSubmittingPassport,
      },
    ]
  }, [
    address,
    scoreQuery.data,
    scoreQuery.error,
    scoreQuery.isError,
    scoreQuery.isLoading,
    scoreQuery.isRefetching,
    hasSubmittedPassportForAddress,
    isSubmittingPassport,
    submitPassportForScoring,
  ])

  return (
    <Sheet
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)
      }}
    >
      {trigger === "text" ? (
        <SheetTrigger className={className}>Open GyraHub</SheetTrigger>
      ) : (
        <SheetTrigger asChild>
          <button
            aria-label="Open GyraHub"
            className={cn(
              "inline-flex shrink-0 items-center justify-center gap-2 rounded-md px-3 text-sm font-semibold shadow-sm backdrop-blur transition-colors",
              hasTriggerScore
                ? "bg-background/70 text-foreground hover:bg-accent/60 dark:bg-white/[0.05] dark:hover:bg-white/[0.08]"
                : triggerNeedsAttention
                ? "bg-amber-50 text-amber-900 hover:bg-amber-100 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-950"
                : "bg-background/70 hover:bg-accent/60 hover:text-accent-foreground dark:bg-white/[0.04] dark:hover:bg-white/[0.07]",
              compact ? "h-10 text-xs" : "h-10",
              className
            )}
          >
            <PiFingerprintLight
              className={cn(
                "size-4",
                triggerNeedsAttention ? "text-amber-600" : "text-primary"
              )}
            />
            {!hasTriggerScore && (
              <span className={compact ? "hidden sm:inline" : undefined}>
                GyraHub
              </span>
            )}
            {address && scoreQuery.isLoading && (
              <HiArrowPath className="size-4 animate-spin text-muted-foreground" />
            )}
            {hasTriggerScore && (
              <span className="text-xs font-bold tabular-nums text-foreground">
                {triggerScoreValue.toFixed(2)}
              </span>
            )}
            {triggerNeedsAttention && (
              <span
                className={`${
                  compact ? "hidden sm:inline-flex" : "inline-flex"
                } items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-900 dark:text-amber-200`}
              >
                <HiExclamationTriangle className="size-3.5" />
                <span className={compact ? "hidden sm:inline" : undefined}>
                  Check
                </span>
              </span>
            )}
          </button>
        </SheetTrigger>
      )}
      <SheetContent
        side={sheetSide}
        className="!overflow-hidden !p-0 transition-[width,max-width] duration-300 ease-out"
        style={
          sheetSide === "right"
            ? {
                width: `${drawerWidth}px`,
                maxWidth: "calc(100vw - 1rem)",
              }
            : undefined
        }
      >
        <div
          className={cn(
            "grid h-full min-h-[80vh] grid-cols-1",
            guideOpen
              ? "md:grid-cols-[minmax(0,1fr)_300px]"
              : "md:grid-cols-[minmax(0,1fr)]"
          )}
        >
          <div className="flex h-full min-w-0 flex-col bg-background px-3 py-4 md:p-4">
            <div className="flex-1">
              <SheetHeader className="pr-10 text-left">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div>
                      <SheetTitle className="flex items-center gap-2 text-2xl tracking-tight">
                        <PiFingerprintLight className="size-6 shrink-0" />
                        <span>GyraHub</span>
                      </SheetTitle>
                      <SheetDescription className="mt-1 text-left">
                        Manage your Human Passport score and Loop eligibility.
                      </SheetDescription>
                    </div>
                  </div>
                  <button
                    className="inline-flex items-center gap-2 rounded-full border border-border/70 bg-muted/30 px-3 py-2 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                    onClick={() => setGuideOpen((current) => !current)}
                    type="button"
                  >
                    {guideOpen ? "Hide guide" : "View guide"}
                    {guideOpen ? (
                      <HiChevronRight className="size-4" />
                    ) : (
                      <HiArrowRight className="size-4" />
                    )}
                  </button>
                </div>
              </SheetHeader>

              <div className="mt-4 overflow-hidden rounded-[1.2rem] border border-border/50 bg-muted/20 shadow-sm">
                <div className="flex min-h-[72px] items-center justify-between gap-4 bg-background/90 p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                    Connected wallet
                  </p>
                  <div className="flex items-center gap-2">
                    {address ? (
                      <>
                        <HiCheckBadge className="size-4 text-primary" />
                        <span className="font-mono text-foreground">
                          {truncateAddress(address)}
                        </span>
                      </>
                    ) : (
                      <span className="text-foreground">Not connected</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-2.5 mt-4">
                {methods.map((method) => (
                  <IdentityHubMethodCard
                    key={method.id}
                    method={{
                      ...method,
                      score: method.score ?? undefined,
                    }}
                  />
                ))}
              </div>

              {!guideOpen && (
                <button
                  className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                  onClick={() => setGuideOpen(true)}
                  type="button"
                >
                  Your score is too low?
                  <span className="inline-flex items-center gap-1">
                    Open guide
                    <HiArrowRight className="size-4" />
                  </span>
                </button>
              )}
            </div>

            <SheetClose asChild>
              <button
                className="mt-4 inline-flex w-full justify-center rounded-xl border border-border px-4 py-2 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
                onClick={() => {
                  setOpen(false)
                }}
              >
                Close GyraHub
              </button>
            </SheetClose>
          </div>

          {guideOpen && (
            <div className="min-w-0 border-t border-border/50 bg-muted/30 px-3 py-4 md:w-[300px] md:border-l md:border-t-0 md:px-4">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-xl font-semibold tracking-tight">
                    Step-by-step guide
                  </h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Follow this path to keep your Human Passport score current.
                  </p>
                </div>
                <button
                  className="inline-flex size-9 items-center justify-center rounded-full border border-border/70 bg-background/80 text-muted-foreground transition-colors hover:text-foreground"
                  onClick={() => setGuideOpen(false)}
                  type="button"
                >
                  <HiChevronLeft className="size-4" />
                </button>
              </div>

              <div className="space-y-3">
                {gyraHubSteps.map((step, index) => (
                  <div key={step.title} className="flex items-start gap-3">
                    <div className="flex size-6 shrink-0 items-center justify-center border border-border rounded-full bg-accent text-foreground dark:bg-secondary dark:text-secondary-foreground">
                      {index + 1}
                    </div>
                    <div className="pt-0.5">
                      {step.href ? (
                        <a
                          href={step.href}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 font-medium text-foreground transition-colors hover:text-primary"
                        >
                          {step.title}
                          <FiExternalLink className="size-3.5" />
                        </a>
                      ) : (
                        <p className="font-medium text-foreground">
                          {step.title}
                        </p>
                      )}
                      <p className="mt-1 text-sm leading-6 text-muted-foreground">
                        {step.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
