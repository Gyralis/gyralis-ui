"use client"

import { useState, type ReactNode } from "react"
import { useConnectModal } from "@rainbow-me/rainbowkit"
import { LuCheckCircle2, LuClock, LuTicket, LuWallet } from "react-icons/lu"
import { formatUnits } from "viem"
import { useSwitchChain } from "wagmi"

import { findUiSeason } from "@/config/gnosis-season.mjs"
import { gnosisSeasonEnabled, seasonNetwork } from "@/config/local-season"
import { earlyBirdBonus } from "@/lib/participation/season-games"
import {
  entryStep,
  exitAction,
  remainingTime,
  seasonCancellation,
} from "@/lib/season-pool/entry"
import {
  seasonChain,
  useSeasonTimestamp,
} from "@/lib/season-pool/use-local-season"

import { useContractSeason } from "./local-season-provider"
import { SeasonRegistrationDialog } from "./season-registration-dialog"
import {
  RegistrationStatus,
  SeasonTicket,
  TicketBarcode,
} from "./season-ticket"

const gasCurrency = gnosisSeasonEnabled ? "xDAI" : "local ETH"

function amount(value: bigint) {
  return `${formatUnits(value, 6)} mUSDC`
}

export function failureMessage(error: Error) {
  if (/denied|reject|4001/i.test(error.message))
    return "Wallet request declined. You can try again."
  if (
    /different local chain|block .*not found|chain has changed/i.test(
      error.message
    )
  )
    return gnosisSeasonEnabled
      ? "Check your Gnosis wallet network and refresh the Season."
      : "Check that your wallet uses http://127.0.0.1:8545 for Anvil."
  return (
    error.message.split("\n")[0].slice(0, 160) ||
    "Transaction failed. Check the wallet and try again."
  )
}

type LocalSeason = ReturnType<typeof useContractSeason>
type SeasonData = NonNullable<LocalSeason["data"]>

function SeasonClock({ pool, deployment, leaderboard }: SeasonData) {
  const { config, state } = pool
  const timestamp = useSeasonTimestamp(pool)
  const scoringEnd = BigInt(deployment.scoringEndsAt)
  if (state === "Scheduled")
    return (
      <span className="text-sm text-primary">
        Registration opens in{" "}
        {remainingTime(config.registrationOpensAt, timestamp)}
      </span>
    )
  if (seasonCancellation(pool))
    return (
      <div className="grid gap-1 text-sm sm:text-right">
        <strong className="text-amber-300">Season cancelled</strong>
        {pool.wallet?.canRefund && (
          <span className="tabular-nums">
            Claim refund within {remainingTime(pool.refundDeadline, timestamp)}
          </span>
        )}
      </div>
    )
  if (state === "ClaimsOpen") {
    return (
      <div className="grid gap-1 text-xs sm:text-right">
        <strong className="text-primary">
          Prize claims open · {remainingTime(pool.claimDeadline, timestamp)}{" "}
          left
        </strong>
        <span className="text-muted-foreground">
          Closes {new Date(Number(pool.claimDeadline) * 1000).toLocaleString()}
        </span>
      </div>
    )
  }
  if (state === "DisputeWindow") {
    return (
      <span className="text-sm text-primary">
        Results published · Review ends in{" "}
        {remainingTime(pool.disputeDeadline, timestamp)}
      </span>
    )
  }
  if (state !== "Registering") {
    return (
      <span className="text-sm text-primary">
        {state === "RegistrationClosed"
          ? timestamp < scoringEnd
            ? "Registration closed · Scoring open"
            : leaderboard
            ? "Scoring complete · Results unpublished"
            : "Registration closed · Awaiting results"
          : state.replace(/([a-z])([A-Z])/g, "$1 $2")}
        {state === "RegistrationClosed" &&
          gnosisSeasonEnabled &&
          ` · Publication deadline in ${remainingTime(
            config.rootDeadline,
            timestamp
          )}`}
      </span>
    )
  }
  const early = pool.timestamp < config.startsAt
  const late = config.startsAt > 0n && !early
  const deadline = early ? config.startsAt : config.registrationClosesAt
  const closesAt = new Date(Number(deadline) * 1000)
  const countdown = (
    <time
      className="tabular-nums"
      dateTime={closesAt.toISOString()}
      title={closesAt.toLocaleString()}
    >
      {remainingTime(deadline, timestamp)}
    </time>
  )
  if (pool.wallet?.status === "Registered")
    return (
      <RegistrationStatus
        label={
          early
            ? "Season starts in"
            : late
            ? "Late registration"
            : "Registration"
        }
      >
        <span className={late ? "s-ticket-late-countdown" : undefined}>
          {!early && "closes in "}
          {countdown}
        </span>
      </RegistrationStatus>
    )
  return (
    <RegistrationStatus
      label={late ? "Last chance to join" : "Join the season"}
    >
      <span className={late ? "s-ticket-late-countdown" : undefined}>
        · {countdown} left
      </span>
    </RegistrationStatus>
  )
}

function prizeMessage(pool: SeasonData["pool"]) {
  const { wallet, state } = pool
  if (!wallet) return
  const { award } = wallet
  if (wallet.status === "Claimed")
    return award
      ? `You received ${amount(BigInt(award.prize))} for rank #${award.rank}.`
      : "Your prize has been paid."
  if (state === "Scheduled") return "Registration has not opened yet."
  const cancellation = seasonCancellation(pool)
  if (cancellation)
    return wallet.canRefund && !wallet.gasBalance
      ? `You need ${gasCurrency} for gas to claim a refund.`
      : cancellation.message
  if (state === "Ended") return "The claim window has closed."
  if (state !== "ClaimsOpen" && state !== "DisputeWindow") return
  if (!pool.published) return "Waiting for verified prize data."
  if (!award) {
    const proofExpected = wallet.proofExpected
    return proofExpected
      ? "Unable to verify this wallet’s prize."
      : "This wallet has no prize in this Season."
  }
  if (state === "DisputeWindow")
    return `Rank #${award.rank} · ${amount(
      BigInt(award.prize)
    )} pending review.`
  if (!wallet.gasBalance) return `You need ${gasCurrency} for gas to claim.`
  return `Rank #${award.rank} · Confirm in your wallet to receive ${amount(
    BigInt(award.prize)
  )}.`
}

export function WalletAccess({
  connected,
  register = false,
}: {
  connected: boolean
  register?: boolean
}) {
  const { openConnectModal } = useConnectModal()
  const network = useSwitchChain()
  if (!connected)
    return (
      <button
        type="button"
        className="p-button"
        disabled={!openConnectModal}
        onClick={openConnectModal}
      >
        {register ? (
          "Register"
        ) : (
          <>
            <LuWallet aria-hidden="true" />{" "}
            {gnosisSeasonEnabled ? "Connect wallet" : "Connect test wallet"}
          </>
        )}
      </button>
    )
  const switchError = gnosisSeasonEnabled
    ? "Select Gnosis Mainnet (100) in your wallet."
    : "Select Anvil (31337) in your wallet using http://127.0.0.1:8545."
  return (
    <>
      <button
        type="button"
        className="p-button"
        disabled={network.isPending}
        title={network.error ? switchError : undefined}
        onClick={() => network.switchChain({ chainId: seasonChain.id })}
      >
        {network.isPending
          ? "Switching…"
          : register && network.error
          ? "Retry switch"
          : `Switch to ${seasonNetwork}`}
      </button>
      {network.error && (
        <span role="alert" className={register ? "sr-only" : undefined}>
          {switchError}
        </span>
      )}
    </>
  )
}

function duration(seconds: number) {
  if (seconds % 60) return `${seconds} seconds`
  return seconds === 60 ? "1 minute" : `${seconds / 60} minutes`
}

function dateTime(seconds: bigint) {
  return (
    new Date(Number(seconds) * 1000).toLocaleString("en-GB", {
      dateStyle: "medium",
      timeStyle: "medium",
      timeZone: "UTC",
    }) + " UTC"
  )
}

function ContractSeasonRules({ data }: { data: SeasonData }) {
  const { pool, deployment } = data
  const { config, tiers } = pool
  return (
    <section className="p-surface s-panel">
      <h2>Season {deployment.editionId} · Prizes &amp; rules</h2>
      <p>
        Entry costs {amount(pool.price)}. At least {config.minParticipants}{" "}
        players must register.
      </p>
      {gnosisSeasonEnabled && (
        <p>mUSDC is a test token. Transactions on Gnosis Mainnet cost xDAI.</p>
      )}
      {config.registrationOpensAt > 0n && (
        <p>Registration opens {dateTime(config.registrationOpensAt)}.</p>
      )}
      <p>
        Season starts {dateTime(config.startsAt || config.registrationClosesAt)}
        .
      </p>
      <p>
        Registration closes {dateTime(config.registrationClosesAt)}.
        {config.cancelDeadline > 0n &&
          ` Cancel before ${dateTime(config.cancelDeadline)}${
            config.cancelFeeBps
              ? ` for a ${config.cancelFeeBps / 100}% fee`
              : " for a full refund"
          }.`}
      </p>
      <p>
        Prize pool ·{" "}
        {amount(pool.rootPublished ? pool.snapshotBalance : pool.pool)}
      </p>
      <p>
        {tiers.length
          ? `Payouts by rank · ${tiers
              .map((t) => `${t.winners} × ${t.bps / 100}%`)
              .join(" / ")}`
          : "Payout tiers pending."}
      </p>
      <p>
        Results are due by {dateTime(config.rootDeadline)}. Review lasts{" "}
        {duration(config.disputeWindow)} after publication. Winners then have{" "}
        {duration(config.claimWindow)} to claim.
      </p>
      <p>
        If the season is cancelled, eligible players have{" "}
        {duration(config.claimWindow)} to request a refund.
      </p>
    </section>
  )
}

function ticketPool(editionId: number, balance?: bigint) {
  const target = gnosisSeasonEnabled ? findUiSeason(editionId)?.guarantee : null
  if (target)
    return {
      value: formatUnits(target, 6),
      token: "mUSDC",
    }
  return {
    value: balance === undefined ? "—" : formatUnits(balance, 6),
    token: balance === undefined ? undefined : "mUSDC",
    label: "Prize pool",
  }
}

type SeasonHeaderProps = {
  compact?: boolean
  pageHeader?: boolean
  title?: string
}

function RegistrationTicket({
  season,
  data,
  compact,
  pageHeader,
  title = "Gyralis Claiming Season",
}: SeasonHeaderProps & {
  season: LocalSeason
  data: SeasonData
}) {
  const { pool, deployment } = data
  const { wallet } = pool
  const { transaction, onNetwork, walletReady, walletError } = season
  const step = entryStep(pool)
  const pending = transaction.isPending || season.pending
  const canRegister = step === "approve" || step === "register"
  const registered = wallet?.status === "Registered"
  const issue =
    season.checkingWallet || season.error
      ? null
      : walletError
      ? `Reconnect your wallet to ${seasonNetwork}.`
      : transaction.error
      ? failureMessage(transaction.error)
      : onNetwork && step === "funds"
      ? "Insufficient mUSDC."
      : onNetwork && step === "gas"
      ? `You need ${gasCurrency} for gas.`
      : null

  return (
    <header
      id="local-season"
      className={compact ? "s-season-header is-compact" : "s-season-header"}
    >
      <SeasonTicket
        edition={String(deployment.editionId).padStart(2, "0")}
        registered={registered}
        fee={{ value: formatUnits(pool.price, 6), token: "mUSDC" }}
        startsAt={
          new Date(
            Number(pool.config.startsAt || pool.config.registrationClosesAt) *
              1000
          )
        }
        prizePool={ticketPool(deployment.editionId, pool.pool)}
        markers={<TicketBarcode />}
        pageHeader={pageHeader}
        title={title}
        entryAction={
          season.checkingWallet || season.error ? (
            <span role="status">
              {season.error ? "Retrying…" : "Checking wallet…"}
            </span>
          ) : wallet && !onNetwork ? (
            <WalletAccess connected register />
          ) : pending && transaction.variables?.type === "cancel" ? (
            <button type="button" className="p-button" disabled role="status">
              Unregistering…
            </button>
          ) : registered ? (
            <span role="status">
              <LuTicket aria-hidden="true" /> Registered
            </span>
          ) : (
            <SeasonRegistrationDialog
              key={`${deployment.deploymentBlockHash}:${deployment.edition}:${
                wallet?.account ?? "guest"
              }`}
              pool={pool}
              pending={pending}
              stage={season.registrationStage}
              canSubmit={walletReady && canRegister && onNetwork}
              issue={issue}
              onRegister={() => transaction.mutate({ type: "join" })}
            />
          )
        }
        description={
          registered ? (
            "You’re registered for this season."
          ) : pool.timestamp < pool.config.startsAt ? (
            <>
              Early ticket ·{" "}
              <strong className="text-primary">+{earlyBirdBonus} SP</strong> at
              season start
            </>
          ) : (
            "Claim daily. Compete. Win."
          )
        }
      >
        <SeasonClock {...data} />
      </SeasonTicket>
    </header>
  )
}

function EntryControls({
  season,
  pool,
}: {
  season: LocalSeason
  pool: SeasonData["pool"]
}) {
  const { transaction, onNetwork, walletReady, walletError } = season
  const { wallet } = pool
  const cancellation = seasonCancellation(pool)
  const exit = exitAction(pool)
  const exitButton = exit && (
    <button
      type="button"
      className={
        exit.enabled
          ? "p-button"
          : "p-button secondary disabled:!cursor-not-allowed"
      }
      disabled={
        !exit.enabled || !onNetwork || !walletReady || !wallet?.gasBalance
      }
      onClick={() => transaction.mutate({ type: exit.type })}
    >
      {exit.label}
    </button>
  )
  if (!wallet || !onNetwork)
    return (
      <>
        {cancellation && <p className="text-sm">{cancellation.message}</p>}
        {exitButton}
        <WalletAccess connected={!!wallet} />
      </>
    )
  const expiredPrize =
    pool.state === "Ended" &&
    !cancellation &&
    wallet.status === "Registered" &&
    wallet.award
  const claim =
    wallet.claimsOpen && wallet.award && wallet.gasBalance
      ? wallet.award
      : undefined
  const success = {
    join: "Registration confirmed.",
    approve: "Fee approved.",
    register: "Registration confirmed.",
    cancel: "Entry cancelled. Your fee was returned.",
    claim: "Prize claimed.",
    refund: "Refund confirmed.",
  }

  return (
    <>
      <div className="min-w-0 flex-1 basis-56">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          {!cancellation &&
            !expiredPrize &&
            (wallet.status === "Registered" || wallet.status === "Claimed") && (
              <LuCheckCircle2 className="text-primary" aria-hidden="true" />
            )}
          {expiredPrize ? (
            <strong className="text-amber-300">Prize expired</strong>
          ) : (
            <strong>
              {wallet.status === "Unregistered"
                ? "Not registered"
                : wallet.status}
            </strong>
          )}
          <span
            className="text-xs text-muted-foreground"
            title={wallet.account}
          >
            {wallet.account.slice(0, 6)}…{wallet.account.slice(-4)}
          </span>
          <span className="text-xs">
            {amount(wallet.balance ?? 0n)} available
          </span>
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {expiredPrize
            ? `The claim window for your ${amount(
                BigInt(expiredPrize.prize)
              )} prize has closed.`
            : prizeMessage(pool) ?? "Registration has closed."}
        </p>
      </div>
      {transaction.isPending ? (
        <button
          type="button"
          className="p-button secondary"
          disabled
          role="status"
        >
          Waiting for confirmation…
        </button>
      ) : exitButton ? (
        exitButton
      ) : claim ? (
        <button
          type="button"
          className="p-button"
          disabled={!walletReady}
          onClick={() => transaction.mutate({ type: "claim" })}
        >
          Claim {amount(BigInt(claim.prize))}
        </button>
      ) : null}
      {walletError ? (
        <p role="alert">Reconnect the wallet to {seasonNetwork}.</p>
      ) : transaction.error ? (
        <p className="w-full text-xs text-amber-300" role="alert">
          {failureMessage(transaction.error)}
        </p>
      ) : (
        transaction.isSuccess && (
          <p className="w-full text-xs text-primary" role="status">
            {success[transaction.variables.type]}{" "}
            <span
              title={transaction.data}
              className="font-mono text-muted-foreground"
            >
              {gnosisSeasonEnabled ? (
                <a
                  href={`https://gnosisscan.io/tx/${transaction.data}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  View receipt ↗
                </a>
              ) : (
                `${transaction.data.slice(0, 10)}…${transaction.data.slice(-6)}`
              )}
            </span>
          </p>
        )
      )}
    </>
  )
}

function SeasonStandings({
  data,
  expanded,
}: {
  data: SeasonData
  expanded: boolean
}) {
  const [all, setAll] = useState(expanded)
  const { leaderboard, pool } = data
  if (!leaderboard) return null
  const { rows } = leaderboard
  const current = pool.wallet?.account.toLowerCase()
  const visible = all
    ? rows
    : rows.filter(
        (row) => row.rank <= 3 || row.account.toLowerCase() === current
      )
  return (
    <section
      className="w-full border-t border-white/10 pt-4"
      aria-label="Season leaderboard"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Season leaderboard</h3>
        <span className="text-xs text-muted-foreground">
          Block {leaderboard.snapshotBlock} · {rows.length} players
        </span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {pool.published
          ? `Results published · ${amount(
              pool.totalClaimed
            )} claimed out of ${amount(pool.snapshotBalance)}.`
          : "Prizes are projected. Claims open after publication and the dispute window."}
      </p>
      <table className="my-3 w-full text-right text-xs tabular-nums sm:text-sm">
        <thead className="text-muted-foreground">
          <tr>
            <th scope="col" className="py-2 text-left">
              Rank
            </th>
            <th scope="col" className="text-left">
              Wallet
            </th>
            <th scope="col">Points</th>
            <th scope="col">mUSDC</th>
          </tr>
        </thead>
        <tbody>
          {visible.map(({ account, rank, score, prizeRaw }) => {
            const mine = account.toLowerCase() === current
            return (
              <tr
                key={account}
                className={`border-t border-white/10 ${
                  mine ? "text-primary" : ""
                }`}
              >
                <td className="py-2 text-left">{rank}</td>
                <th scope="row" className="text-left font-normal">
                  <span title={account} className="font-mono">
                    {account.slice(0, 6)}…{account.slice(-4)}
                  </span>
                  {mine && <strong className="ml-1 text-xs">You</strong>}
                </th>
                <td>{score.toLocaleString("en-US")}</td>
                <td>
                  {prizeRaw === "0" ? "—" : formatUnits(BigInt(prizeRaw), 6)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {rows.length > 3 && (
        <button
          type="button"
          className="p-button secondary small"
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? "Show fewer" : `Show all ${rows.length} players`}
        </button>
      )}
    </section>
  )
}

export function LocalSeasonPanel({
  tabs,
  showRules = false,
  ...props
}: SeasonHeaderProps & {
  expanded?: boolean
  showRules?: boolean
  tabs?: ReactNode
}) {
  const season = useContractSeason()
  return (
    <>
      <SeasonPanelContent season={season} {...props} />
      {tabs}
      {showRules && season.data && <ContractSeasonRules data={season.data} />}
      {showRules && season.waiting && (
        <p className="p-muted">Season rules will appear after deployment.</p>
      )}
    </>
  )
}

function SeasonPanelContent({
  season,
  expanded = false,
  compact = true,
  pageHeader,
  title,
}: SeasonHeaderProps & { season: LocalSeason; expanded?: boolean }) {
  const { data, error } = season
  if (gnosisSeasonEnabled && !season.rules)
    return (
      <p role="alert">
        Unknown Season.{" "}
        <a href="/games" className="text-primary">
          Open the current Season
        </a>
      </p>
    )
  if (season.waiting) {
    const { editionId } = season.waiting
    return (
      <header
        id="local-season"
        className={compact ? "s-season-header is-compact" : "s-season-header"}
      >
        <SeasonTicket
          pageHeader={pageHeader}
          title={title ?? "Gyralis Claiming Season"}
          edition={String(editionId).padStart(2, "0")}
          registered={false}
          markers={<TicketBarcode />}
          prizePool={ticketPool(editionId)}
          description="Gnosis · Registration details will appear after deployment."
        >
          <span className="flex items-center gap-2" role="status">
            <LuClock aria-hidden="true" /> Awaiting launch
          </span>
        </SeasonTicket>
      </header>
    )
  }
  if (!data) {
    return (
      <section id="local-season" className="p-surface s-panel" role="status">
        {error
          ? gnosisSeasonEnabled
            ? "Gnosis Season unavailable. Retrying the contract check…"
            : "Anvil unavailable. Retrying the contract check…"
          : `Reading the ${seasonNetwork} Season…`}
      </section>
    )
  }
  return (
    <DeployedSeason
      season={season}
      data={data}
      title={title}
      compact={compact}
      pageHeader={pageHeader}
      expanded={expanded}
    />
  )
}

function DeployedSeason({
  season,
  data,
  expanded,
  compact,
  pageHeader,
  title,
}: SeasonHeaderProps & {
  season: LocalSeason
  data: SeasonData
  expanded: boolean
}) {
  const { pool, deployment } = data
  if (pool.state === "Registering")
    return (
      <RegistrationTicket
        season={season}
        data={data}
        compact={compact}
        pageHeader={pageHeader}
        title={title}
      />
    )
  const cancellation = seasonCancellation(pool)
  return (
    <section
      id="local-season"
      className="p-surface s-panel scroll-mt-24"
      aria-label={`${seasonNetwork} Season`}
    >
      <div className="flex w-full flex-wrap items-center justify-between gap-2">
        <h2>
          {seasonNetwork} · Season {deployment.editionId}
        </h2>
        <SeasonClock {...data} />
      </div>
      {cancellation && (
        <div role="status" className="text-sm">
          {cancellation.reason}
        </div>
      )}
      <dl className="grid w-full grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          [
            "Prize pool",
            amount(pool.rootPublished ? pool.snapshotBalance : pool.pool),
          ],
          ["Entries", pool.count],
          ["Entry fee", amount(pool.price)],
          [
            "Paid places",
            cancellation
              ? 0
              : pool.tiers.reduce((sum, tier) => sum + tier.winners, 0),
          ],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex w-full flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
        <EntryControls season={season} pool={pool} />
      </div>
      <div className="text-xs text-muted-foreground">
        {!cancellation && (
          <p>
            Prizes ·{" "}
            {pool.tiers
              .map(({ winners, bps }) => `${winners} × ${bps / 100}%`)
              .join(" · ")}
          </p>
        )}
        <p className="mt-1">
          {gnosisSeasonEnabled
            ? "Gnosis Mainnet · mUSDC is a test token. Transactions cost xDAI."
            : "Anvil · Local test funds only."}
        </p>
      </div>
      {!cancellation && (
        <SeasonStandings
          key={deployment.deploymentBlockHash}
          data={data}
          expanded={expanded}
        />
      )}
    </section>
  )
}
