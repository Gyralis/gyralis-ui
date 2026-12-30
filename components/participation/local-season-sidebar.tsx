"use client"

import Link from "next/link"
import { LuArrowRight, LuChevronDown, LuTicket } from "react-icons/lu"
import { formatUnits } from "viem"

import { gnosisSeasonEnabled, seasonNetwork } from "@/config/local-season"
import { remainingTime, seasonCancellation } from "@/lib/season-pool/entry"
import {
  useSeasonTimestamp,
  type SeasonPoolSnapshot,
} from "@/lib/season-pool/use-local-season"

import { failureMessage, WalletAccess } from "./local-season-panel"
import { useContractSeason } from "./local-season-provider"

function phaseLabel(pool: SeasonPoolSnapshot) {
  if (seasonCancellation(pool)) return "Season cancelled"
  switch (pool.state) {
    case "Scheduled":
      return "Upcoming"
    case "Registering":
      return "Registration open"
    case "RegistrationClosed":
      return "Registration closed"
    case "DisputeWindow":
      return "Results published"
    case "ClaimsOpen":
      return "Prize claims open"
    case "Ended":
      return "Season ended"
    default:
      return "Season details"
  }
}

export function LocalSeasonSidebar({ summary = false }: { summary?: boolean }) {
  const { data, waiting, rules, error, checkingWallet, transaction } =
    useContractSeason()
  const pool = data?.pool
  const id =
    data?.deployment.editionId ?? waiting?.editionId ?? rules?.editionId
  const title = id ? `Season ${String(id).padStart(2, "0")}` : "Season"
  const open = !error && pool?.state === "Registering"
  const live =
    open && pool.config.startsAt > 0n && pool.timestamp >= pool.config.startsAt
  const phase = error
    ? "Retrying…"
    : live
    ? "Season Live"
    : pool
    ? phaseLabel(pool)
    : waiting
    ? "Awaiting launch"
    : rules
    ? "Loading…"
    : "Season unavailable"
  const registered = open && pool.wallet?.status === "Registered"
  const status = !open
    ? phase
    : checkingWallet
    ? "Checking wallet…"
    : transaction.isPending && transaction.variables?.type === "cancel"
    ? "Unregistering…"
    : registered
    ? "You’re registered"
    : transaction.isPending && transaction.variables?.type === "join"
    ? "Registering…"
    : pool.wallet?.status === "Cancelled"
    ? "You’ve unregistered"
    : phase
  if (summary)
    return (
      <>
        <strong>{title}</strong>
        <span>{status}</span>
      </>
    )

  const walletStatus = registered ? (
    <p className="s-entry-confirmed" role="status">
      <LuTicket aria-hidden="true" /> {status}
    </p>
  ) : status !== phase ? (
    <p role="status">{status}</p>
  ) : null

  return (
    <section
      className="p-season-points p-surface is-compact s-season-rail"
      aria-label={title}
    >
      <div className="p-sp-header">
        <h2 className="p-eyebrow">{title}</h2>
        {live && (
          <span className="s-registration-status s-pill is-green">
            <strong>{phase}</strong>
          </span>
        )}
      </div>
      {!live && (
        <p className={open ? "s-registration-status" : "p-muted"}>
          <strong>{phase}</strong>
        </p>
      )}
      {open && (
        <>
          {!live && walletStatus}
          <RegistrationDetails pool={pool} live={live} />
          {live && walletStatus}
        </>
      )}
      {pool && !registered && !error && (
        <Link
          className="p-text-link"
          href={`/games?edition=${pool.config.editionId}#local-season`}
        >
          {open ? "View season ticket" : "View season"}{" "}
          <LuArrowRight aria-hidden="true" />
        </Link>
      )}
    </section>
  )
}

function RegistrationDetails({
  pool,
  live,
}: {
  pool: SeasonPoolSnapshot
  live: boolean
}) {
  const now = useSeasonTimestamp(pool)
  const { config, wallet } = pool
  const upcoming = config.startsAt > now
  const registered = wallet?.status === "Registered"
  const canCancel =
    registered && wallet.canCancel && now < config.cancelDeadline
  return (
    <>
      <dl>
        <div>
          <dt>
            {live
              ? "Late reg closes in"
              : upcoming
              ? "Season starts in"
              : "Registration closes in"}
          </dt>
          <dd>
            {remainingTime(
              upcoming ? config.startsAt : config.registrationClosesAt,
              now
            )}
          </dd>
        </div>
        <div>
          <dt>Players</dt>
          <dd>{pool.count}</dd>
        </div>
      </dl>
      {canCancel && (
        <details
          className="s-manage-registration"
          key={`${config.editionId}:${wallet.account}`}
        >
          <summary className="p-text-link">
            Manage registration <LuChevronDown aria-hidden="true" />
          </summary>
          <Unregister
            pool={pool}
            remaining={remainingTime(config.cancelDeadline, now)}
          />
        </details>
      )}
    </>
  )
}

function Unregister({
  pool,
  remaining,
}: {
  pool: SeasonPoolSnapshot
  remaining: string
}) {
  const { transaction, pending, onNetwork, walletReady, walletError } =
    useContractSeason()
  const { cancelFeeBps } = pool.config
  const busy = pending || transaction.isPending
  const cancelling =
    transaction.isPending && transaction.variables?.type === "cancel"
  const problem = walletError
    ? `Reconnect your wallet to ${seasonNetwork}.`
    : !pool.wallet?.gasBalance
    ? `You need ${gnosisSeasonEnabled ? "xDAI" : "local ETH"} for gas.`
    : transaction.variables?.type === "cancel" && transaction.error
    ? failureMessage(transaction.error)
    : null
  return (
    <div className="s-unregister">
      <p>
        Unregister within <strong className="tabular-nums">{remaining}</strong>{" "}
        {cancelFeeBps
          ? `for a ${cancelFeeBps / 100}% fee.`
          : `for a full refund of ${formatUnits(pool.price, 6)} mUSDC.`}
      </p>
      {onNetwork ? (
        <>
          {problem && <p role="alert">{problem}</p>}
          <button
            type="button"
            className="p-button danger"
            disabled={
              busy || !walletReady || !!walletError || !pool.wallet?.gasBalance
            }
            onClick={() => transaction.mutate({ type: "cancel" })}
          >
            {cancelling ? "Unregistering…" : "Unregister"}
          </button>
        </>
      ) : (
        <WalletAccess connected />
      )}
    </div>
  )
}
