import type { ReactNode } from "react"
import Image from "next/image"
import { LuCoins, LuLayers, LuUsers } from "react-icons/lu"

import {
  getDashboardPageData,
  type DashboardLoopSummary,
  type DashboardPageData,
  type DashboardPeriodTableRow,
} from "@/lib/dashboard"
import { coverageNote } from "@/lib/dashboard/community"
import { activeDirectoryLoops } from "@/lib/loops/loop-requirements"
import { InfoNotice } from "@/components/ui/info-notice"
import { InfoTooltip } from "@/components/ui/info-tooltip"
import { DashboardCharts } from "@/components/dashboard/dashboard-charts"
import { DashboardStatCard } from "@/components/dashboard/dashboard-stat-card"

// Dashboard and Milestones share the same per-network snapshots.
export const dynamic = "force-dynamic"

const number = new Intl.NumberFormat("en-US")
const averageTokens = new Intl.NumberFormat("en-US", {
  maximumSignificantDigits: 6,
})
const activeLoopKeys = new Set(
  activeDirectoryLoops().map((loop) => loop.historyLoopKey)
)
const formatPercent = (value: number | null) =>
  value == null ? "—" : `${value.toFixed(1)}%`

function formatTokenAmount(value: string | null, precision = 3) {
  if (!value) return "—"
  const [integer, fraction = ""] = value.split(".")
  const decimals = fraction.slice(0, precision).replace(/0+$/, "")
  return number.format(BigInt(integer)) + (decimals ? `.${decimals}` : "")
}

function DashboardSection({
  id,
  title,
  context,
  children,
}: {
  id: string
  title: string
  context: string
  children: ReactNode
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="dashboard-section"
    >
      <header className="p-section-title dashboard-heading">
        <h2 id={`${id}-title`}>{title}</h2>
        <span>{context}</span>
      </header>
      {children}
    </section>
  )
}

function Overview({ data }: { data: DashboardPageData }) {
  const { overview, tokenSummaries } = data
  const { retention } = overview
  return (
    <DashboardSection id="overview" title="Overview" context="All time">
      <div className="dashboard-totals">
        <DashboardStatCard
          icon={<LuLayers />}
          label="Total claims"
          value={number.format(overview.totalClaims)}
          highlightStat="Claim rate"
          stats={{
            Registrations: number.format(overview.totalRegistrations),
            "Claim rate": formatPercent(overview.claimParticipationRatePercent),
          }}
        />
        <DashboardStatCard
          icon={<LuUsers />}
          label="Registered wallets"
          value={number.format(overview.globalUniqueRegisteredUsers)}
          highlightStat="Claiming wallets"
          stats={{
            "Claiming wallets": number.format(overview.globalUniqueClaimUsers),
            "Never claimed":
              overview.globalRegisteredButNeverClaimedUsers == null
                ? null
                : number.format(overview.globalRegisteredButNeverClaimedUsers),
            Conversion:
              overview.walletConversionPercent == null
                ? null
                : formatPercent(overview.walletConversionPercent),
          }}
        />
        <article className="dashboard-retention p-surface">
          <h3>Wallet retention</h3>
          {retention ? (
            <dl>
              {retention.thresholds.map(({ minimum, wallets }) => (
                <div key={minimum}>
                  <dt>{minimum}+ claims</dt>
                  <dd>{number.format(wallets)}</dd>
                </div>
              ))}
              <div>
                <dt>
                  Active in 30 days
                  <InfoTooltip
                    label="How active wallets are counted"
                    message={`Unique wallets across ${retention.networks.join(
                      " and "
                    )}. Claim totals are all time. Active wallets registered or claimed in the last 30 days.`}
                  />
                </dt>
                <dd>{number.format(retention.active30Days)}</dd>
              </div>
            </dl>
          ) : (
            <p className="dashboard-caption">
              Wallet activity is temporarily unavailable.
            </p>
          )}
        </article>
        <article className="dashboard-tokens p-surface">
          <h3>
            <LuCoins aria-hidden="true" />
            Token distribution
          </h3>
          <dl>
            {tokenSummaries.map((token) => (
              <div key={token.tokenAddress ?? token.tokenSymbol}>
                <dt>{token.tokenSymbol}</dt>
                <dd>
                  <strong>
                    {token.tokenSymbol === "HNY" && overview.claimedHny != null
                      ? number.format(overview.claimedHny)
                      : formatTokenAmount(token.totalClaimedAmount)}
                  </strong>{" "}
                  claimed
                </dd>
                <dd>
                  {formatTokenAmount(token.totalDistributedAmount)} distributed
                  (est.)
                </dd>
              </div>
            ))}
          </dl>
          {tokenSummaries.length === 1 &&
            overview.claimedAmountRatePercent != null && (
              <p>
                {formatPercent(overview.claimedAmountRatePercent)} of estimated
                distribution claimed
              </p>
            )}
        </article>
      </div>
    </DashboardSection>
  )
}

function LoopActivity({ loops }: { loops: DashboardLoopSummary[] }) {
  if (!loops.length)
    return <InfoNotice>No Loop activity is available yet.</InfoNotice>

  return (
    <div
      className="dashboard-loops"
      role="region"
      aria-labelledby="loops-title"
      tabIndex={0}
    >
      <table className="p-table">
        <caption className="sr-only">
          All-time activity and rewards by Loop
        </caption>
        <thead>
          <tr>
            <th scope="col">Loop</th>
            <th scope="col">Wallets</th>
            <th scope="col">Registrations</th>
            <th scope="col">Claims</th>
            <th scope="col">Claim rate</th>
            <th scope="col">Claimed</th>
            <th scope="col">Avg. per claim</th>
            <th scope="col">Distributed (est.)</th>
          </tr>
        </thead>
        <tbody>
          {loops.map(({ meta, ...loop }) => (
            <tr key={loop.loopKey}>
              <th scope="row">
                <div className="p-loop-title">
                  <Image src={meta.logoSrc} alt="" width={40} height={40} />
                  <div>
                    <strong>{meta.title}</strong>
                    <p>
                      {meta.chainName} ·{" "}
                      {meta.contractType === "superLoop" ? "SuperLoop" : "Loop"}
                    </p>
                  </div>
                </div>
              </th>
              <td>{number.format(loop.uniqueUserCount)}</td>
              <td>{number.format(loop.totalRegistrationsCount)}</td>
              <td>{number.format(loop.totalClaimsCount)}</td>
              <td className="dashboard-rate">
                {formatPercent(loop.claimParticipationRatePercent)}
              </td>
              <td>
                {formatTokenAmount(loop.totalClaimedAmount)}{" "}
                <span>{meta.tokenSymbol}</span>
              </td>
              <td>
                {loop.totalClaimsCount > 0 &&
                loop.totalClaimedAmount != null ? (
                  <>
                    {averageTokens.format(
                      Number(loop.totalClaimedAmount) / loop.totalClaimsCount
                    )}{" "}
                    <span>{meta.tokenSymbol}</span>
                  </>
                ) : (
                  "—"
                )}
              </td>
              <td>
                {formatTokenAmount(loop.totalDistributedAmount)}{" "}
                <span>{meta.tokenSymbol}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function PeriodDetails({ rows }: { rows: DashboardPeriodTableRow[] }) {
  if (!rows.length)
    return <InfoNotice>No completed periods are available yet.</InfoNotice>

  return (
    <div
      className="p-surface dashboard-periods"
      role="region"
      aria-label="Completed Loop periods"
      tabIndex={0}
    >
      <table className="p-table">
        <caption className="sr-only">
          Registrations, claims and token amounts by completed period
        </caption>
        <thead>
          <tr>
            {[
              "Loop / period ended",
              "Registrations",
              "Claims",
              "Claim rate",
              "Distributed (est.)",
              "Claimed",
              "Unclaimed (est.)",
              "New wallets",
            ].map((label) => (
              <th key={label} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.loopKey}-${row.period}`}>
              <th scope="row">
                {row.loopName}
                <span>
                  {row.periodEndedLongLabel ?? `Period ${row.period}`}
                </span>
              </th>
              <td>{number.format(row.registrations)}</td>
              <td>{number.format(row.claims)}</td>
              <td>{formatPercent(row.claimRatePercent)}</td>
              <td>
                {formatTokenAmount(row.distributedAmount, 4)} {row.tokenSymbol}
              </td>
              <td>
                {formatTokenAmount(row.claimedAmount, 4)} {row.tokenSymbol}
              </td>
              <td>
                {formatTokenAmount(row.unclaimedAmount, 4)} {row.tokenSymbol}
              </td>
              <td>{number.format(row.newUsers)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default async function DashboardPage() {
  let data: DashboardPageData
  try {
    data = await getDashboardPageData({ periodsBack: 7 })
  } catch (error) {
    console.error("[dashboard] Unable to load statistics", error)
    return (
      <InfoNotice>
        Dashboard statistics are temporarily unavailable. Please try again
        later.
      </InfoNotice>
    )
  }
  const note = coverageNote(data.coverage)
  const { charts, loopSummaries } = data
  const chartLoops = loopSummaries.filter(
    (loop) => loop.meta.chainName === "Gnosis"
  )

  return (
    <>
      {note && <InfoNotice>{note}</InfoNotice>}
      <Overview data={data} />
      <DashboardSection
        id="loops"
        title="Loop Activity"
        context={`${loopSummaries.length} ${
          loopSummaries.length === 1 ? "Loop" : "Loops"
        }`}
      >
        <LoopActivity loops={loopSummaries} />
      </DashboardSection>
      <DashboardSection id="trends" title="Charts" context="Gnosis">
        {charts.periods.length ? (
          <>
            <p className="dashboard-caption">
              {charts.periods.length === 1
                ? "The latest completed period"
                : `The last ${charts.periods.length} completed periods`}{" "}
              for {chartLoops.map((loop) => loop.meta.title).join(" and ")}.
              Dates show when each period ended.
            </p>
            <DashboardCharts
              loops={chartLoops.map(({ loopKey, meta }) => {
                const color =
                  loopKey === "1hive" ? "var(--p-green)" : "var(--p-sky)"
                return {
                  loopKey,
                  title: meta.title,
                  shortTitle: meta.shortTitle,
                  color,
                  softColor: `color-mix(in srgb, ${color} 35%, transparent)`,
                }
              })}
              tokenSymbol={chartLoops[0]?.meta.tokenSymbol ?? null}
              registrationsByPeriod={charts.registrationsByPeriod}
              claimsByPeriod={charts.claimsByPeriod}
              claimRateByPeriod={charts.claimRateByPeriod}
              cumulativeUniqueUsersByPeriod={
                charts.cumulativeUniqueUsersByPeriod
              }
              distributionByPeriod={charts.distributionByPeriod}
            />
          </>
        ) : (
          <InfoNotice>
            No completed Gnosis periods are available yet.
          </InfoNotice>
        )}
      </DashboardSection>
      <DashboardSection
        id="details"
        title="Period Details"
        context={`Up to ${data.filters.periodsBack} per active Loop`}
      >
        <PeriodDetails
          rows={data.tables.periodSummary.filter((row) =>
            activeLoopKeys.has(row.loopKey)
          )}
        />
        <p className="dashboard-caption">
          Indexed through{" "}
          {data.indexedBlocks
            .map(
              (entry) =>
                `${entry.chainName} block ${number.format(entry.blockNumber)}`
            )
            .join(" · ")}
        </p>
      </DashboardSection>
    </>
  )
}
