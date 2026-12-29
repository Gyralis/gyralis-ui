"use client"

import { useEffect, useState } from "react"
import { useConnectModal } from "@rainbow-me/rainbowkit"
import { LuCheckCircle2, LuClock, LuWallet } from "react-icons/lu"
import { formatUnits } from "viem"
import { useSwitchChain } from "wagmi"

import { gnosisMock, seasons } from "@/config/gnosis-season.mjs"
import { gnosisSeasonEnabled, seasonNetwork } from "@/config/local-season"
import {
  entryStep,
  exitAction,
  remainingTime,
  seasonCancellation,
} from "@/lib/season-pool/entry"
import { seasonChain, useLocalSeason } from "@/lib/season-pool/use-local-season"

const gasCurrency = gnosisSeasonEnabled ? "xDAI" : "local ETH"

function ContractLinks({ edition }: { edition?: string }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-primary">
      {[
        ["Mock USDC", gnosisMock.token],
        ["Factory", gnosisMock.factory],
        ...(edition ? [["Season contract", edition]] : []),
      ].map(([label, address]) => (
        <a
          key={address}
          href={`https://gnosisscan.io/address/${address}`}
          title={address}
          target="_blank"
          rel="noreferrer"
          className="hover:underline"
        >
          {label} ↗
        </a>
      ))}
    </div>
  )
}

function amount(value: bigint) {
  return `${formatUnits(value, 6)} mUSDC`
}

function failureMessage(error: Error) {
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

type LocalSeason = ReturnType<typeof useLocalSeason>
type SeasonData = NonNullable<LocalSeason["data"]>

function SeasonClock({ pool, deployment, leaderboard }: SeasonData) {
  const { config, state } = pool
  // Only interpolate the displayed clock. Eligibility always uses the latest block.
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    if (!gnosisSeasonEnabled) return
    setElapsed(0)
    const start = Date.now()
    const timer = setInterval(
      () => setElapsed(Math.floor((Date.now() - start) / 1000)),
      1000
    )
    return () => clearInterval(timer)
  }, [pool.blockNumber])
  const timestamp = pool.timestamp + BigInt(elapsed)
  const beforeStart = pool.timestamp < config.startsAt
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
        {state === "RefundActive" &&
          pool.count > 0 &&
          pool.wallet?.status !== "Refunded" && (
            <span className="tabular-nums">
              Claim refund within{" "}
              {remainingTime(pool.refundDeadline, timestamp)}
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
  return (
    <div className="grid gap-1 text-xs tabular-nums sm:text-right">
      <span className="flex items-center gap-1.5 font-semibold text-primary sm:justify-end">
        <LuClock aria-hidden="true" />
        {beforeStart ? "Registration" : "Late entry"} closes in{" "}
        {remainingTime(config.registrationClosesAt, timestamp)}
      </span>
      <span
        className={
          pool.wallet?.canCancel
            ? "font-semibold text-primary"
            : "text-muted-foreground"
        }
      >
        {timestamp < config.cancelDeadline
          ? `${
              pool.wallet?.canCancel
                ? "Cancel registration within"
                : "Cancellation closes in"
            } ${remainingTime(config.cancelDeadline, timestamp)}`
          : "Cancellation closed"}
      </span>
    </div>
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

function WalletAccess({ connected }: { connected: boolean }) {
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
        <LuWallet aria-hidden="true" />{" "}
        {gnosisSeasonEnabled ? "Connect wallet" : "Connect test wallet"}
      </button>
    )
  return (
    <>
      <button
        type="button"
        className="p-button"
        disabled={network.isPending}
        onClick={() => network.switchChain({ chainId: seasonChain.id })}
      >
        {network.isPending ? "Switching…" : `Switch to ${seasonNetwork}`}
      </button>
      {network.error && (
        <span role="alert">
          {gnosisSeasonEnabled
            ? "Select Gnosis Mainnet (100) in your wallet."
            : "Select Anvil (31337) in your wallet using http://127.0.0.1:8545."}
        </span>
      )}
    </>
  )
}

function EditionLinks({ selected }: { selected: number }) {
  return (
    <div className="flex flex-wrap gap-3 text-xs text-primary">
      {seasons
        .filter((s) => s.editionId !== selected)
        .map(({ editionId }) => (
          <a
            key={editionId}
            className="hover:underline"
            href={`/games?edition=${editionId}#local-season`}
          >
            View Season {editionId}
          </a>
        ))}
    </div>
  )
}

function duration(seconds: number) {
  if (seconds % 60) return `${seconds} seconds`
  return seconds === 60 ? "1 minute" : `${seconds / 60} minutes`
}

export function GnosisRules() {
  const { rules } = useLocalSeason()
  if (!rules) return null
  const { ticketPrice, minParticipants, tiers, schedule } = rules
  return (
    <section className="p-surface s-panel">
      <h2>Mock Season {rules.editionId} rules</h2>
      <p>
        Approve {amount(ticketPrice)}, then confirm registration. You can cancel
        for a full refund before the cancellation deadline. Each wallet
        transaction costs xDAI on Gnosis Mainnet.
      </p>
      <p>
        At least {minParticipants} players must register. Prizes in rank order
        are {tiers.map((t) => `${t.winners} × ${t.bps / 100}%`).join(" / ")} of
        the pool.
      </p>
      <p>
        Scores are simulated.{" "}
        {schedule.scoring > 0 &&
          `Scoring continues for ${duration(
            schedule.scoring
          )} after registration closes. `}
        Once results are published, review lasts {duration(schedule.dispute)}.
        Winners then have {duration(schedule.claim)} to claim.
      </p>
      <p>
        If the Season fails or results are disputed, registered wallets have{" "}
        {duration(schedule.claim)} to request a refund here.
      </p>
    </section>
  )
}

function WaitingSeason({ season }: { season: LocalSeason }) {
  const { waiting, onNetwork } = season
  if (!waiting) return null
  const { address, balance, gas } = waiting
  return (
    <section
      id="local-season"
      className="p-surface s-panel scroll-mt-24"
      aria-label="Gnosis mock Season"
    >
      <div className="flex w-full flex-wrap items-center justify-between gap-3">
        <h2>Gnosis · Mock Season</h2>
        <span
          className="flex items-center gap-1.5 text-sm font-semibold text-primary"
          role="status"
        >
          <LuClock aria-hidden="true" />
          Awaiting launch
        </span>
      </div>
      <div className="text-sm">
        <p>
          Registration will appear here when Season {waiting.editionId} opens.
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Gnosis Mainnet · Test tokens only. Wallet transactions cost real xDAI.
        </p>
      </div>
      <div className="flex w-full flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
        {address && balance !== undefined && gas !== undefined ? (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span
              className="font-mono text-xs text-muted-foreground"
              title={address}
            >
              {address.slice(0, 6)}…{address.slice(-4)}
            </span>
            <strong>{amount(balance)}</strong>
            <span className="text-xs text-muted-foreground">
              {formatUnits(gas, 18)} xDAI
            </span>
          </div>
        ) : (
          <span className="text-sm">Connect to check your test balance.</span>
        )}
        {(!address || !onNetwork) && <WalletAccess connected={!!address} />}
      </div>
      <EditionLinks selected={waiting.editionId} />
      <ContractLinks />
    </section>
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
  const { wallet, price } = pool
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
  const step = entryStep(pool)
  const claim =
    wallet.claimsOpen && wallet.award && wallet.gasBalance
      ? wallet.award
      : undefined
  const fee = amount(price)
  const labels = {
    approve: `Approve ${fee}`,
    register: `Register · ${fee}`,
  }
  const help = {
    connect: "",
    approve: "Step 1 of 2 · Approve the entry fee, then register.",
    register: "Step 2 of 2 · Select Register to complete your entry.",
    cancel: `Cancel your registration to get ${fee} back. You can register again before entry closes.`,
    locked: "Your entry is confirmed. Cancellation has closed.",
    closed: "Registration has closed.",
    gas: `You need ${gasCurrency} for gas.`,
    funds: "Insufficient mUSDC. Switch to the funded test player.",
  }
  const success = {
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
            (wallet.status === "Registered" || wallet.status === "Claimed") && (
              <LuCheckCircle2 className="text-primary" aria-hidden="true" />
            )}
          <strong>
            {wallet.status === "Unregistered"
              ? "Not registered"
              : wallet.status}
          </strong>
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
          {prizeMessage(pool) ?? help[step]}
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
      ) : (
        (step === "approve" || step === "register") && (
          <button
            type="button"
            className="p-button"
            disabled={!walletReady}
            onClick={() => transaction.mutate({ type: step })}
          >
            {labels[step]}
          </button>
        )
      )}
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

function MockStandings({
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
      aria-label="Mock leaderboard"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Mock leaderboard</h3>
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

export function LocalSeasonPanel({ expanded = false }: { expanded?: boolean }) {
  const season = useLocalSeason()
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
  if (season.waiting) return <WaitingSeason season={season} />
  if (!data) {
    return (
      <section id="local-season" className="p-surface s-panel" role="status">
        {error
          ? gnosisSeasonEnabled
            ? "Gnosis Season unavailable. Retrying the contract check…"
            : "Anvil unavailable. Run pnpm season:mock:start to start a local Season."
          : `Reading the ${seasonNetwork} Season…`}
      </section>
    )
  }
  const { pool, deployment } = data
  const cancellation = seasonCancellation(pool)
  return (
    <section
      id="local-season"
      className="p-surface s-panel scroll-mt-24"
      aria-label={`${seasonNetwork} mock Season`}
    >
      <div className="flex w-full flex-wrap items-center justify-between gap-2">
        <h2>
          {seasonNetwork} · {gnosisSeasonEnabled ? "Mock Season" : "Season"}{" "}
          {deployment.editionId}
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
            amount(pool.published ? pool.snapshotBalance : pool.pool),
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
            ? "Gnosis Mainnet · Mock prizes and scores. Transactions cost real xDAI."
            : "Local test funds only · Scores are simulated."}
        </p>
      </div>
      {gnosisSeasonEnabled && (
        <>
          <EditionLinks selected={deployment.editionId} />
          <ContractLinks edition={deployment.edition} />
        </>
      )}
      {!cancellation && (
        <MockStandings
          key={deployment.deploymentBlockHash}
          data={data}
          expanded={expanded}
        />
      )}
    </section>
  )
}
