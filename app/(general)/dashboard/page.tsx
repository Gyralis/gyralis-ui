import Image from "next/image"
import type { IconType } from "react-icons"
import { FaChartLine, FaCoins, FaUsers } from "react-icons/fa"
import { LuInfo } from "react-icons/lu"

import { getDashboardPageData, type DashboardPageData } from "@/lib/dashboard"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { DashboardCharts } from "@/components/dashboard/dashboard-charts"
import { DashboardSectionNav } from "@/components/dashboard/dashboard-section-nav"
import { DashboardStatCard } from "@/components/dashboard/dashboard-stat-card"
import { BackToLoopsLink } from "@/components/layout/back-to-loops-link"
import { LoopTypeBadge } from "@/components/loops/loop-type-badge"

type OverviewStatGroupProps = {
  title: string
  mainValue: string
  mainSuffix?: string | null
  tone: "primary" | "secondary"
  icon: IconType
  rate?: {
    label: string
    value: number | null
  }
  substats: {
    label: string
    value: string
    tone?: "positive" | "muted"
  }[]
}

type OverviewEngagementCardProps = {
  totalRegistrations: string
  totalClaims: string
  claimRate: number | null
}

type LoopRateStatCardProps = {
  label: string
  value: number | null
}

export const revalidate = 300

const sectionItems = [
  { id: "overview", label: "Overview" },
  { id: "loops", label: "Loop Activity" },
  { id: "trends", label: "Charts" },
  { id: "details", label: "Period Details" },
]

const loopChartColors: Record<
  string,
  {
    color: string
    softColor: string
  }
> = {
  "1hive": {
    color: "hsl(var(--primary))",
    softColor: "hsl(var(--primary) / 0.35)",
  },
  blockscout: {
    color: "#2B6CB0",
    softColor: "rgb(43 108 176 / 0.35)",
  },
}

const fallbackLoopChartColors = {
  color: "hsl(var(--secondary))",
  softColor: "hsl(var(--secondary) / 0.35)",
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("en-US").format(value)
}

function formatPercent(value: number | null) {
  if (value == null) return "N/A"
  return `${(Math.ceil(value * 10) / 10).toFixed(1)}%`
}

function formatTokenAmount(
  value: string | null,
  symbol?: string | null,
  maxDecimals = 4
) {
  if (!value) return "N/A"

  const [integerPart, decimalPart = ""] = value.split(".")
  const formattedInteger = new Intl.NumberFormat("en-US").format(
    Number.parseInt(integerPart, 10)
  )
  const trimmedDecimal = decimalPart.slice(0, maxDecimals).replace(/0+$/, "")
  const formattedValue = trimmedDecimal
    ? `${formattedInteger}.${trimmedDecimal}`
    : formattedInteger

  return symbol ? `${formattedValue} ${symbol}` : formattedValue
}

function formatTokenAmountParts(
  value: string | null,
  symbol?: string | null,
  maxDecimals = 4
) {
  if (!value) {
    return { value: "N/A", symbol: null }
  }

  const [integerPart, decimalPart = ""] = value.split(".")
  const formattedInteger = new Intl.NumberFormat("en-US").format(
    Number.parseInt(integerPart, 10)
  )
  const trimmedDecimal = decimalPart.slice(0, maxDecimals).replace(/0+$/, "")

  return {
    value: trimmedDecimal
      ? `${formattedInteger}.${trimmedDecimal}`
      : formattedInteger,
    symbol: symbol ?? null,
  }
}

function formatTokenSummaryAmounts(
  summaries: Array<{
    tokenSymbol: string | null
    totalDistributedAmount: string | null
    totalClaimedAmount: string | null
    totalUnclaimedAmount: string | null
  }>,
  key: "totalDistributedAmount" | "totalClaimedAmount" | "totalUnclaimedAmount"
) {
  return summaries
    .map((summary) => formatTokenAmount(summary[key], summary.tokenSymbol, 2))
    .join(" · ")
}

function OverviewStatGroup({
  title,
  mainValue,
  mainSuffix,
  tone,
  icon: Icon,
  rate,
  substats,
}: OverviewStatGroupProps) {
  const isPrimary = tone === "primary"
  const rateValue = Math.max(0, Math.min(rate?.value ?? 0, 100))

  return (
    <Card className="tamagotchi-card h-full p-0">
      <div
        className={`pointer-events-none absolute inset-0 ${
          isPrimary
            ? "bg-[radial-gradient(circle_at_18%_18%,rgba(28,231,131,0.1),transparent_42%)]"
            : "bg-[radial-gradient(circle_at_18%_18%,rgba(140,75,255,0.12),transparent_42%)]"
        }`}
      />
      <Icon
        className={`pointer-events-none absolute right-6 top-6 size-20 opacity-10 ${
          isPrimary ? "text-primary" : "text-secondary"
        }`}
      />
      <CardContent className="relative z-10 flex h-full flex-col gap-3 p-0">
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            {title}
          </p>
          <div
            className={`flex flex-wrap items-baseline gap-x-2 text-5xl font-semibold tracking-tight sm:text-6xl ${
              isPrimary ? "text-primary" : "text-secondary"
            }`}
          >
            <span>{mainValue}</span>
            {mainSuffix ? (
              <span className="text-sm font-semibold uppercase tracking-[0.16em] text-muted-foreground sm:text-base">
                {mainSuffix}
              </span>
            ) : null}
          </div>
        </div>

        <div className="mt-auto grid gap-2.5">
          {substats.map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-border/60 bg-muted/20 p-3"
            >
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                {stat.label}
              </p>
              <p
                className={`mt-1 text-lg font-semibold tracking-tight ${
                  stat.tone === "positive"
                    ? isPrimary
                      ? "text-primary"
                      : "text-secondary"
                    : stat.tone === "muted"
                    ? "text-muted-foreground"
                    : "text-card-foreground"
                }`}
              >
                {stat.value}
              </p>
            </div>
          ))}
          {rate ? (
            <div className="space-y-3 pt-1">
              <div className="flex items-end justify-between gap-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  {rate.label}
                </p>
                <p className="text-lg font-semibold tracking-tight text-card-foreground">
                  {formatPercent(rate.value)}
                </p>
              </div>
              <div className="h-3 overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full rounded-full ${
                    isPrimary
                      ? "bg-[linear-gradient(135deg,#1ce783_0%,#4ade80_100%)]"
                      : "bg-[linear-gradient(135deg,#8c4bff_0%,#a855f7_100%)]"
                  }`}
                  style={{ width: `${rateValue}%` }}
                />
              </div>
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  )
}

function OverviewEngagementCard({
  totalRegistrations,
  totalClaims,
  claimRate,
}: OverviewEngagementCardProps) {
  const rateValue = Math.max(0, Math.min(claimRate ?? 0, 100))

  return (
    <Card className="tamagotchi-card h-full p-0">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_18%,rgba(28,231,131,0.08),transparent_38%),radial-gradient(circle_at_86%_20%,rgba(140,75,255,0.1),transparent_34%)]" />
      <FaChartLine className="pointer-events-none absolute right-6 top-6 size-20 text-primary opacity-10" />
      <CardContent className="relative z-10 flex h-full flex-col gap-6 p-0">
        <div className="space-y-4">
          <p className="text-2xl font-semibold tracking-tight text-card-foreground">
            Engagement Metrics
          </p>
          <div className="h-px bg-border/70" />
        </div>

        <div className="grid gap-3">
          <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Total Registrations
            </p>
            <p className="mt-1 text-2xl font-semibold tracking-tight text-card-foreground">
              {totalRegistrations}
            </p>
          </div>
          <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Total Claims
            </p>
            <p className="mt-1 text-2xl font-semibold tracking-tight text-card-foreground">
              {totalClaims}
            </p>
          </div>
        </div>

        <div className="mt-auto space-y-3">
          <div className="flex items-end justify-between gap-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Overall Claim Rate
            </p>
            <p className="text-3xl font-semibold tracking-tight text-card-foreground">
              {formatPercent(claimRate)}
            </p>
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-[linear-gradient(135deg,#1ce783_0%,#4ade80_100%)]"
              style={{ width: `${rateValue}%` }}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function LoopRateStatCard({ label, value }: LoopRateStatCardProps) {
  const rateValue = Math.max(0, Math.min(value ?? 0, 100))

  return (
    <Card className="rounded-2xl border-border/70 bg-card/80 shadow-none backdrop-blur-xl">
      <CardContent className="space-y-3 p-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {label}
        </p>
        <div className="space-y-3">
          <p className="text-2xl font-semibold tracking-tight text-card-foreground sm:text-3xl">
            {formatPercent(value)}
          </p>
          <div className="h-2.5 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-[linear-gradient(135deg,#1ce783_0%,#4ade80_100%)]"
              style={{ width: `${rateValue}%` }}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

export default async function DashboardPage() {
  let data: DashboardPageData
  try {
    data = await getDashboardPageData({ periodsBack: 7 })
  } catch (error) {
    console.error("[dashboard] Unable to load statistics", error)
    return (
      <main className="mx-auto max-w-2xl px-4 py-16">
        <Card>
          <CardHeader>
            <CardTitle>Dashboard temporarily unavailable</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <p className="text-muted-foreground">
              We couldn’t load the statistics right now. Please try again later.
              You can still visit Loops.
            </p>
            <BackToLoopsLink />
          </CardContent>
        </Card>
      </main>
    )
  }
  const activeTokenSummaries = data.tokenSummaries.filter(
    (summary) => Number(summary.totalDistributedAmount ?? 0) > 0
  )
  const displayedTokenSummaries = activeTokenSummaries.length
    ? activeTokenSummaries
    : data.tokenSummaries
  const tokenSummary =
    displayedTokenSummaries.length === 1
      ? displayedTokenSummaries[0]
      : undefined
  const chartTokenSummary = data.tokenSummaries.find(
    (summary) => summary.tokenSymbol === "HNY"
  )
  const indexedBlockLabel = data.indexedBlocks
    .map(
      (entry) =>
        `${entry.chainName} block ${new Intl.NumberFormat("en-US").format(
          entry.blockNumber
        )}`
    )
    .join(" · ")
  const totalDistributedOverview = tokenSummary
    ? formatTokenAmountParts(
        tokenSummary.totalDistributedAmount,
        tokenSummary.tokenSymbol,
        2
      )
    : {
        value: "Mixed",
        symbol: `${data.tokenSummaries.length} tokens`,
      }
  return (
    <div className="relative min-h-screen overflow-hidden bg-background text-foreground">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,hsl(var(--primary)/0.14),transparent_28%),radial-gradient(circle_at_top_right,hsl(var(--secondary)/0.16),transparent_26%),linear-gradient(180deg,hsl(var(--background)/0.98),hsl(var(--background)))]" />
        <div className="absolute inset-y-0 left-0 w-40 bg-[linear-gradient(90deg,hsl(var(--muted)/0.65),transparent)] lg:w-64" />
      </div>

      <div className="relative z-10 mx-auto flex max-w-screen-2xl flex-col gap-8 px-4 pb-16 pt-6 sm:px-6 lg:pl-32 lg:pr-8 lg:pt-8 xl:pl-36 xl:pr-10">
        <div className="lg:fixed lg:left-6 lg:top-24 lg:z-30">
          <DashboardSectionNav
            items={sectionItems}
            brand={{
              logoSrc: "/gyralis-logo.svg",
              title: "Gyralis",
              version: "v2.1.0",
            }}
            footerNote="Live indexed data, refreshed every five minutes."
            footerTimestamp={indexedBlockLabel}
          />
        </div>

        <header className="group relative min-h-[340px] overflow-hidden rounded-[2rem] border border-border/70 bg-transparent sm:min-h-[380px] dark:bg-slate-950">
          <Image
            src="/dashboard-header.png"
            alt=""
            fill
            priority
            sizes="(min-width: 1536px) 1360px, (min-width: 1024px) calc(100vw - 11rem), calc(100vw - 2rem)"
            className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(2,6,23,0.36)_0%,rgba(2,6,23,0.23)_38%,rgba(2,6,23,0.07)_100%),linear-gradient(180deg,rgba(2,6,23,0.04)_0%,rgba(2,6,23,0.26)_100%)] dark:bg-[linear-gradient(90deg,rgba(2,6,23,0.72)_0%,rgba(2,6,23,0.46)_38%,rgba(2,6,23,0.14)_100%),linear-gradient(180deg,rgba(2,6,23,0.08)_0%,rgba(2,6,23,0.52)_100%)]" />
          <BackToLoopsLink className="absolute left-5 top-5 z-20 border-white/15 bg-black/35 text-slate-200 hover:border-primary/45 hover:bg-primary/15 hover:text-primary sm:left-6 sm:top-6" />
          <div className="relative z-10 flex min-h-[340px] flex-col justify-end gap-5 px-6 pb-6 pt-20 sm:min-h-[380px] sm:px-8 sm:pb-8 xl:px-10 xl:pb-10">
            <div className="space-y-3">
              <h1 className="max-w-5xl text-5xl font-semibold tracking-tight text-slate-100 sm:text-6xl xl:text-7xl">
                Gyralis{" "}
                <span className="bg-[linear-gradient(135deg,#1ce783_0%,#4ade80_100%)] bg-clip-text text-transparent">
                  Dashboard
                </span>
              </h1>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <p className="max-w-3xl text-base leading-7 text-slate-300 sm:text-xl sm:leading-8">
                  Live loops analytics for tracking participation, claims, and
                  token distribution across the Gyralis ecosystem.
                </p>
                <div className="inline-flex w-fit shrink-0 rounded-full bg-black/45 px-4 py-2 text-sm font-medium text-slate-200 ring-1 ring-white/10 backdrop-blur">
                  Indexed through {indexedBlockLabel}
                </div>
              </div>
            </div>
          </div>
        </header>

        <div className="space-y-12">
          <section id="overview" className="scroll-mt-24 space-y-5">
            <div className="space-y-2">
              <h2 className="text-xl pl-2 font-semibold">Overview</h2>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <OverviewStatGroup
                title="Unique Registered Users"
                tone="primary"
                icon={FaUsers}
                mainValue={formatNumber(
                  data.overview.globalUniqueRegisteredUsers
                )}
                rate={{
                  label: "Registered Users Claimed",
                  value: data.overview.claimParticipationRatePercent,
                }}
                substats={[
                  {
                    label: "Unique Claim Users",
                    value: formatNumber(data.overview.globalUniqueClaimUsers),
                    tone: "positive",
                  },
                  {
                    label: "Registered But Never Claimed",
                    value: formatNumber(
                      data.overview.globalRegisteredButNeverClaimedUsers
                    ),
                    tone: "muted",
                  },
                ]}
              />
              <OverviewStatGroup
                title="Total Distributed"
                tone="secondary"
                icon={FaCoins}
                mainValue={totalDistributedOverview.value}
                mainSuffix={totalDistributedOverview.symbol}
                rate={{
                  label: "Distributed Tokens Claimed",
                  value: data.overview.claimedAmountRatePercent,
                }}
                substats={[
                  {
                    label: "Total Claimed",
                    value: tokenSummary
                      ? formatTokenAmount(
                          tokenSummary.totalClaimedAmount,
                          tokenSummary.tokenSymbol,
                          2
                        )
                      : formatTokenSummaryAmounts(
                          displayedTokenSummaries,
                          "totalClaimedAmount"
                        ),
                    tone: "positive",
                  },
                  {
                    label: "Total Unclaimed",
                    value: tokenSummary
                      ? formatTokenAmount(
                          tokenSummary.totalUnclaimedAmount,
                          tokenSummary.tokenSymbol,
                          2
                        )
                      : formatTokenSummaryAmounts(
                          displayedTokenSummaries,
                          "totalUnclaimedAmount"
                        ),
                    tone: "muted",
                  },
                ]}
              />
              <OverviewEngagementCard
                totalRegistrations={formatNumber(
                  data.overview.totalRegistrations
                )}
                totalClaims={formatNumber(data.overview.totalClaims)}
                claimRate={data.overview.claimParticipationRatePercent}
              />
            </div>
          </section>

          <section id="loops" className="scroll-mt-24 space-y-5">
            <div className="space-y-2">
              <h2 className="text-xl pl-2 font-semibold">Loop Activity</h2>
            </div>

            <div className="grid gap-5 xl:grid-cols-2">
              {data.loopSummaries.map((loop) => {
                return (
                  <Card
                    key={loop.loopKey}
                    className="overflow-hidden rounded-[26px] border border-border/70 bg-card/80 shadow-[0_30px_80px_-56px_hsl(var(--foreground)/0.2)] backdrop-blur-xl"
                  >
                    <CardHeader className="gap-5 border-b border-border/70 bg-muted/20 p-6">
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-4">
                          <div className="flex size-14 items-center justify-center rounded-2xl border border-border/70 bg-muted/55">
                            <Image
                              src={loop.meta.logoSrc}
                              alt={`${loop.meta.title} logo`}
                              width={34}
                              height={34}
                              className="size-8 object-contain"
                            />
                          </div>
                          <div className="space-y-2">
                            <CardTitle className="text-2xl text-card-foreground">
                              {loop.meta.title}
                            </CardTitle>
                            <LoopTypeBadge
                              isSuper={loop.meta.contractType === "superLoop"}
                            />
                          </div>
                        </div>
                      </div>
                    </CardHeader>

                    <CardContent className="space-y-6 p-6">
                      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <DashboardStatCard
                          label="Unique Users"
                          value={formatNumber(loop.uniqueUserCount)}
                          className="shadow-none"
                        />
                        <DashboardStatCard
                          label="Total Registrations"
                          value={formatNumber(loop.totalRegistrationsCount)}
                          className="shadow-none"
                        />
                        <DashboardStatCard
                          label="Total Claims"
                          value={formatNumber(loop.totalClaimsCount)}
                          className="shadow-none"
                        />
                        <LoopRateStatCard
                          label="Claim Rate"
                          value={loop.claimParticipationRatePercent}
                        />
                      </div>

                      <div>
                        <div className="rounded-2xl border border-border/60 bg-muted/20 p-5">
                          <div className="flex items-center justify-between gap-4">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                              Total Token Flow
                            </p>
                            <span className="text-sm font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                              {loop.meta.tokenSymbol}
                            </span>
                          </div>
                          <div className="mt-4 grid grid-cols-3 divide-x divide-border/60 rounded-2xl border border-border/60 bg-background/35">
                            <div className="flex flex-col items-center justify-center px-3 py-4 text-center">
                              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                                Distributed
                              </p>
                              <p className="mt-1 text-lg font-semibold text-card-foreground">
                                {formatTokenAmount(
                                  loop.totalDistributedAmount,
                                  null,
                                  2
                                )}
                              </p>
                            </div>
                            <div className="flex flex-col items-center justify-center px-3 py-4 text-center">
                              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                                Claimed
                              </p>
                              <p className="mt-1 text-lg font-semibold text-secondary">
                                {formatTokenAmount(
                                  loop.totalClaimedAmount,
                                  null,
                                  2
                                )}
                              </p>
                            </div>
                            <div className="flex flex-col items-center justify-center px-3 py-4 text-center">
                              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                                Unclaimed
                              </p>
                              <p className="mt-1 text-lg font-semibold text-muted-foreground">
                                {formatTokenAmount(
                                  loop.totalUnclaimedAmount,
                                  null,
                                  2
                                )}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          </section>

          <section id="trends" className="scroll-mt-24 space-y-5">
            <div className="space-y-2">
              <h2 className="text-xl pl-2 font-semibold">Charts</h2>
            </div>

            <div className="flex gap-3 rounded-2xl border border-border/70 bg-muted/20 p-4 text-sm leading-6 text-muted-foreground">
              <LuInfo className="mt-1 size-4 shrink-0 text-primary" />
              <p>
                Charts use the day each period ended, show the latest seven
                completed dates from live indexed data, and compare the Gnosis
                loops that share a period cadence and token. Loop cards and
                headline claim counts include every configured chain.
              </p>
            </div>

            <DashboardCharts
              loops={data.loopSummaries
                .filter((loop) => loop.meta.chainName === "Gnosis")
                .map((loop) => {
                  const chartColors =
                    loopChartColors[loop.loopKey] ?? fallbackLoopChartColors

                  return {
                    loopKey: loop.loopKey,
                    title: loop.meta.title,
                    shortTitle: loop.meta.shortTitle,
                    color: chartColors.color,
                    softColor: chartColors.softColor,
                  }
                })}
              tokenSymbol={chartTokenSummary?.tokenSymbol ?? null}
              registrationsByPeriod={data.charts.registrationsByPeriod}
              claimsByPeriod={data.charts.claimsByPeriod}
              claimRateByPeriod={data.charts.claimRateByPeriod}
              cumulativeUniqueUsersByPeriod={
                data.charts.cumulativeUniqueUsersByPeriod
              }
              distributionByPeriod={data.charts.distributionByPeriod}
            />
          </section>

          <section id="details" className="scroll-mt-24 space-y-5">
            <div className="space-y-2">
              <h2 className="text-xl pl-2 font-semibold">Period Details</h2>
            </div>

            <Card className="overflow-hidden rounded-[26px] border border-border/70 bg-card/80 shadow-[0_30px_80px_-56px_hsl(var(--foreground)/0.2)] backdrop-blur-xl">
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-border/70 text-sm">
                    <thead className="bg-muted/20">
                      <tr className="text-left">
                        {[
                          "Period Ended",
                          "Loop",
                          "Registrations",
                          "Claims",
                          "Claim Rate",
                          "Distributed",
                          "Claimed",
                          "Unclaimed",
                          "New Users",
                        ].map((label) => (
                          <th
                            key={label}
                            className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground"
                          >
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {data.tables.periodSummary.map((row) => (
                        <tr
                          key={`${row.loopKey}-${row.period}`}
                          className="bg-transparent"
                        >
                          <td className="whitespace-nowrap px-4 py-3 font-medium text-foreground">
                            {row.periodEndedLongLabel ?? `Period ${row.period}`}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-foreground">
                            {row.loopName}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                            {formatNumber(row.registrations)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                            {formatNumber(row.claims)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                            {formatPercent(row.claimRatePercent)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                            {formatTokenAmount(
                              row.distributedAmount,
                              row.tokenSymbol
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                            {formatTokenAmount(
                              row.claimedAmount,
                              row.tokenSymbol
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                            {formatTokenAmount(
                              row.unclaimedAmount,
                              row.tokenSymbol
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                            {formatNumber(row.newUsers)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </section>
        </div>
      </div>
    </div>
  )
}
