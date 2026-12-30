"use client"

import { useId, useState } from "react"
import Image from "next/image"
import { useConnectModal } from "@rainbow-me/rainbowkit"
import { LuInfo, LuLoader2, LuTicket } from "react-icons/lu"
import { formatUnits } from "viem"

import { earlyBirdBonus } from "@/lib/participation/season-games"
import type { RegistrationStage } from "@/lib/season-pool/client"
import { entryStep, remainingTime } from "@/lib/season-pool/entry"
import {
  useSeasonTimestamp,
  type SeasonPoolSnapshot,
} from "@/lib/season-pool/use-local-season"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"

import { TicketBarcode } from "./season-ticket"

function TicketArtwork({ edition }: { edition: number }) {
  return (
    <div className="s-entry-art" aria-hidden="true">
      <div className="s-entry-pass">
        <div className="s-entry-pass-stub">
          <Image src="/images/season-stub.png" alt="" fill sizes="120px" />
          <TicketBarcode />
          <span>Season</span>
          <strong>{String(edition).padStart(2, "0")}</strong>
          <small>Beta Edition</small>
        </div>
        <div className="s-entry-pass-body">
          <Image src="/images/season-ribbon.png" alt="" fill sizes="320px" />
          <Image src="/gyralis-logo.svg" alt="" width={34} height={30} />
          <span>
            Gyralis <small>Claiming Season</small>
          </span>
        </div>
      </div>
    </div>
  )
}

type RegistrationProps = {
  pool: SeasonPoolSnapshot
  pending: boolean
  stage?: RegistrationStage
  canSubmit: boolean
  issue: string | null
  onRegister: () => void
}

function registrationProgress(
  stage: RegistrationStage | undefined,
  fee: string
) {
  switch (stage) {
    case "approvalRequest":
      return {
        label: "Approve in wallet",
        message: `Allow the season contract to spend ${fee}. You’ll confirm payment next.`,
      }
    case "approvalPending":
      return {
        label: "Waiting for approval…",
        message:
          "Your approval was submitted. You haven’t paid the entry fee yet.",
      }
    case "approved":
      return {
        label: "Approval confirmed",
        message: `Preparing your ${fee} entry payment.`,
      }
    case "paymentRequest":
      return {
        label: "Confirm payment in wallet",
        message: `Pay the ${fee} entry fee to complete your registration.`,
      }
    case "paymentPending":
      return {
        label: "Confirming registration…",
        message: `Your ${fee} payment was submitted. Waiting for network confirmation.`,
      }
    case "paid":
      return {
        label: "Payment confirmed",
        message: "Updating your season ticket…",
      }
    default:
      return {
        label: "Checking entry…",
        message: "Checking your wallet and the entry fee.",
      }
  }
}

export function RegistrationReview({
  pool,
  pending,
  stage,
  canSubmit,
  issue,
  onRegister,
}: RegistrationProps) {
  const now = useSeasonTimestamp(pool)
  const { config, count, price } = pool
  const early = now < config.startsAt
  const cancellable = config.cancelDeadline > now
  const fee = `${formatUnits(price, 6)} mUSDC`
  const progress = pending ? registrationProgress(stage, fee) : null
  const cancellationTime = remainingTime(config.cancelDeadline, now)
  const approvalHintId = useId()
  const approvalHint =
    !pending && entryStep(pool) === "approve"
      ? `First, allow the season contract to spend ${fee} from your wallet. Then confirm the payment to register. Approval alone doesn’t move any tokens.`
      : undefined
  const action = !pool.wallet
    ? "Connect wallet"
    : approvalHint
    ? "Approve and Register"
    : "Register"
  return (
    <>
      <TicketArtwork edition={config.editionId} />
      <div className="s-entry-title-row">
        <DialogTitle className="s-entry-heading" tabIndex={-1}>
          Season {config.editionId}
        </DialogTitle>
        {early && (
          <span className="s-pill is-green">
            <LuTicket aria-hidden="true" />
            Early Bird Entry · +{earlyBirdBonus} SP
          </span>
        )}
      </div>
      {early && (
        <p className="s-entry-bonus">
          Stay registered until the season starts to earn the bonus.
        </p>
      )}
      <dl className="s-entry-breakdown">
        <div>
          <dt>Prize pool</dt>
          <dd>{formatUnits(pool.pool, 6)} mUSDC</dd>
        </div>
        <div>
          <dt>Players</dt>
          <dd>{count}</dd>
        </div>
        <div>
          <dt>Entry fee</dt>
          <dd>{fee}</dd>
        </div>
      </dl>
      <DialogDescription className="s-entry-message" role="status">
        {progress
          ? progress.message
          : cancellable
          ? config.cancelFeeBps
            ? `Cancel within ${cancellationTime} for a ${
                config.cancelFeeBps / 100
              }% fee.`
            : `Cancel within ${cancellationTime} for a full refund.`
          : "The cancellation window has closed. Your entry is final."}
      </DialogDescription>
      {!pending && issue && <p role="alert">{issue}</p>}
      <div className="s-entry-actions">
        <button
          type="button"
          className="p-button"
          aria-busy={pending}
          aria-describedby={approvalHint ? approvalHintId : undefined}
          disabled={pending || !canSubmit || now >= config.registrationClosesAt}
          onClick={onRegister}
        >
          {progress ? (
            <>
              <LuLoader2
                aria-hidden="true"
                className="shrink-0 motion-safe:animate-spin"
              />
              {progress.label}
            </>
          ) : (
            action
          )}
        </button>
        {approvalHint && (
          <TooltipProvider delayDuration={150}>
            <span id={approvalHintId} className="sr-only">
              {approvalHint}
            </span>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="p-info-tooltip" aria-hidden="true">
                  <LuInfo />
                </span>
              </TooltipTrigger>
              <TooltipContent
                sideOffset={6}
                collisionPadding={12}
                className="max-w-64 text-left"
              >
                {approvalHint}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
      </div>
    </>
  )
}

export function SeasonRegistrationDialog(props: RegistrationProps) {
  const [open, setOpen] = useState(false)
  const { openConnectModal } = useConnectModal()
  function connect() {
    // Release the dialog's focus trap before opening the wallet picker.
    setOpen(false)
    requestAnimationFrame(() => openConnectModal?.())
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button type="button" className="p-button">
          {props.pending ? "Registering…" : "Register"}
        </button>
      </DialogTrigger>
      <DialogContent
        className="participation-theme s-registration-dialog dark"
        onOpenAutoFocus={(event) => {
          const title = (event.target as HTMLElement).querySelector("h2")
          if (title) {
            event.preventDefault()
            title.focus({ preventScroll: true })
          }
        }}
      >
        <RegistrationReview
          {...props}
          canSubmit={props.pool.wallet ? props.canSubmit : !!openConnectModal}
          onRegister={props.pool.wallet ? props.onRegister : connect}
        />
      </DialogContent>
    </Dialog>
  )
}
