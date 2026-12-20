"use client"

import type { ReactNode } from "react"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

import type {
  DashboardDistributionByPeriodRow,
  DashboardLoopKey,
  DashboardMetricByPeriodRow,
} from "@/lib/dashboard/types"

type DashboardChartLoop = {
  loopKey: DashboardLoopKey
  title: string
  shortTitle: string
  color: string
  softColor: string
}

type DashboardChartsProps = {
  loops: DashboardChartLoop[]
  tokenSymbol: string | null
  registrationsByPeriod: DashboardMetricByPeriodRow[]
  claimsByPeriod: DashboardMetricByPeriodRow[]
  claimRateByPeriod: DashboardMetricByPeriodRow[]
  cumulativeUniqueUsersByPeriod: DashboardMetricByPeriodRow[]
  distributionByPeriod: DashboardDistributionByPeriodRow[]
}

type ChartDataRow = {
  label: string
  fullLabel: string
  [key: string]: number | string | null
}

type TooltipEntry = {
  color?: string
  dataKey?: string | number
  name?: string
  value?: number | string
  payload?: ChartDataRow
}

type TooltipProps = {
  active?: boolean
  payload?: TooltipEntry[]
  label?: string
}

const chartGridColor = "hsl(var(--border) / 0.55)"
const axisColor = "hsl(var(--muted-foreground))"
const tooltipStyle = {
  backgroundColor: "hsl(var(--popover) / 0.96)",
  border: "1px solid hsl(var(--border) / 0.8)",
  borderRadius: "18px",
  boxShadow: "0 18px 42px -24px hsl(var(--foreground) / 0.35)",
}

function formatCompactNumber(value: number) {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value)
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("en-US").format(value)
}

function formatPercent(value: number) {
  return `${value.toFixed(1)}%`
}

function formatToken(value: number, tokenSymbol?: string | null) {
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  }).format(value)

  return tokenSymbol ? `${formatted} ${tokenSymbol}` : formatted
}

function buildMetricRows(
  rows: DashboardMetricByPeriodRow[],
  loops: DashboardChartLoop[]
): ChartDataRow[] {
  return rows.map((row) => ({
    label: row.periodEndedShortLabel ?? `Period ${row.period}`,
    fullLabel: row.periodEndedLongLabel ?? `Period ${row.period}`,
    ...Object.fromEntries(
      loops.map((loop) => [loop.loopKey, row.values[loop.loopKey] ?? null])
    ),
  }))
}

function buildDistributionRows(
  rows: DashboardDistributionByPeriodRow[]
): ChartDataRow[] {
  const grouped = new Map<number, ChartDataRow>()
  for (const row of rows) {
    const existing: ChartDataRow = grouped.get(row.period) ?? {
      label: row.periodEndedShortLabel ?? `Period ${row.period}`,
      fullLabel: row.periodEndedLongLabel ?? `Period ${row.period}`,
    }
    existing[`${row.loopKey}Claimed`] =
      row.claimedAmount == null ? null : Number(row.claimedAmount)
    existing[`${row.loopKey}Unclaimed`] =
      row.unclaimedAmount == null ? null : Number(row.unclaimedAmount)
    grouped.set(row.period, existing)
  }
  return Array.from(grouped.values())
}

function ChartCard({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <article className="dashboard-chart p-surface">
      <h3>{title}</h3>
      {children}
    </article>
  )
}

function CustomTooltip({
  active,
  payload,
  tokenSymbol,
  valueFormatter,
}: TooltipProps & {
  tokenSymbol?: string | null
  valueFormatter: (value: number, tokenSymbol?: string | null) => string
}) {
  if (!active || !payload?.length) return null

  const fullLabel = payload[0]?.payload?.fullLabel ?? payload[0]?.payload?.label

  return (
    <div style={tooltipStyle} className="min-w-[200px] p-3 text-sm">
      <p className="mb-2 font-medium text-popover-foreground">{fullLabel}</p>
      <div className="space-y-1.5">
        {payload.map((entry) => {
          if (entry.value == null) return null
          const rawValue = Number(entry.value)

          return (
            <div
              key={String(entry.dataKey ?? entry.name ?? "series")}
              className="flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-2 text-muted-foreground">
                <span
                  className="size-2 rounded-full"
                  style={{
                    backgroundColor: entry.color ?? "hsl(var(--foreground))",
                  }}
                />
                <span>{entry.name}</span>
              </div>
              <span className="font-medium text-popover-foreground">
                {valueFormatter(rawValue, tokenSymbol)}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function DashboardCharts({
  loops,
  tokenSymbol,
  registrationsByPeriod,
  claimsByPeriod,
  claimRateByPeriod,
  cumulativeUniqueUsersByPeriod,
  distributionByPeriod,
}: DashboardChartsProps) {
  const registrationsData = buildMetricRows(registrationsByPeriod, loops)
  const claimsData = buildMetricRows(claimsByPeriod, loops)
  const claimRateData = buildMetricRows(claimRateByPeriod, loops)
  const cumulativeData = buildMetricRows(cumulativeUniqueUsersByPeriod, loops)
  const distributionData = buildDistributionRows(distributionByPeriod)

  return (
    <div className="dashboard-charts">
      <div className="dashboard-chart-row">
        <ChartCard title="Registrations">
          <div className="h-[270px]">
            <ResponsiveContainer
              width="100%"
              height="100%"
              minWidth={0}
              debounce={50}
            >
              <BarChart data={registrationsData} barGap={4}>
                <CartesianGrid stroke={chartGridColor} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  width={42}
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(value) => formatCompactNumber(Number(value))}
                />
                <Tooltip
                  cursor={{ fill: "hsl(var(--muted) / 0.35)" }}
                  content={
                    <CustomTooltip
                      valueFormatter={(value) => formatNumber(value)}
                    />
                  }
                />
                <Legend
                  wrapperStyle={{ color: "hsl(var(--muted-foreground))" }}
                />
                {loops.map((loop) => (
                  <Bar
                    isAnimationActive={false}
                    key={loop.loopKey}
                    dataKey={loop.loopKey}
                    name={loop.shortTitle}
                    fill={loop.color}
                    radius={[10, 10, 0, 0]}
                    maxBarSize={28}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard title="Claims">
          <div className="h-[270px]">
            <ResponsiveContainer
              width="100%"
              height="100%"
              minWidth={0}
              debounce={50}
            >
              <LineChart data={claimsData}>
                <CartesianGrid stroke={chartGridColor} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  width={42}
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(value) => formatCompactNumber(Number(value))}
                />
                <Tooltip
                  content={
                    <CustomTooltip
                      valueFormatter={(value) => formatNumber(value)}
                    />
                  }
                />
                <Legend
                  wrapperStyle={{ color: "hsl(var(--muted-foreground))" }}
                />
                {loops.map((loop) => (
                  <Line
                    isAnimationActive={false}
                    key={loop.loopKey}
                    type="monotone"
                    dataKey={loop.loopKey}
                    name={loop.shortTitle}
                    stroke={loop.color}
                    strokeWidth={3}
                    dot={{ r: 4, fill: loop.color, strokeWidth: 0 }}
                    activeDot={{ r: 5 }}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <div className="dashboard-chart-row">
        <ChartCard title="Claimed and estimated unclaimed HNY">
          <div className="h-[270px]">
            <ResponsiveContainer
              width="100%"
              height="100%"
              minWidth={0}
              debounce={50}
            >
              <BarChart data={distributionData} barGap={4}>
                <CartesianGrid stroke={chartGridColor} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  width={42}
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(value) => formatCompactNumber(Number(value))}
                />
                <Tooltip
                  cursor={{ fill: "hsl(var(--muted) / 0.35)" }}
                  content={
                    <CustomTooltip
                      tokenSymbol={tokenSymbol}
                      valueFormatter={(value, symbol) =>
                        formatToken(value, symbol)
                      }
                    />
                  }
                />
                <Legend
                  wrapperStyle={{ color: "hsl(var(--muted-foreground))" }}
                />
                {loops.map((loop) => (
                  <Bar
                    isAnimationActive={false}
                    key={`${loop.loopKey}-claimed`}
                    dataKey={`${loop.loopKey}Claimed`}
                    name={`${loop.shortTitle} Claimed`}
                    stackId={`${loop.loopKey}-stack`}
                    fill={loop.color}
                    radius={[8, 8, 0, 0]}
                    maxBarSize={24}
                  />
                ))}
                {loops.map((loop) => (
                  <Bar
                    isAnimationActive={false}
                    key={`${loop.loopKey}-unclaimed`}
                    dataKey={`${loop.loopKey}Unclaimed`}
                    name={`${loop.shortTitle} Unclaimed`}
                    stackId={`${loop.loopKey}-stack`}
                    fill={loop.softColor}
                    radius={[8, 8, 0, 0]}
                    maxBarSize={24}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard title="Claim rate">
          <div className="h-[270px]">
            <ResponsiveContainer
              width="100%"
              height="100%"
              minWidth={0}
              debounce={50}
            >
              <LineChart data={claimRateData}>
                <CartesianGrid stroke={chartGridColor} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  width={42}
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  domain={[0, 100]}
                  tickFormatter={(value) => `${Number(value)}%`}
                />
                <Tooltip
                  content={
                    <CustomTooltip
                      valueFormatter={(value) => formatPercent(value)}
                    />
                  }
                />
                <Legend
                  wrapperStyle={{ color: "hsl(var(--muted-foreground))" }}
                />
                {loops.map((loop) => (
                  <Line
                    isAnimationActive={false}
                    key={loop.loopKey}
                    type="monotone"
                    dataKey={loop.loopKey}
                    name={loop.shortTitle}
                    stroke={loop.color}
                    strokeWidth={3}
                    dot={{ r: 4, fill: loop.color, strokeWidth: 0 }}
                    activeDot={{ r: 5 }}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <ChartCard title="Cumulative registered wallets">
        <div className="h-[270px]">
          <ResponsiveContainer
            width="100%"
            height="100%"
            minWidth={0}
            debounce={50}
          >
            <LineChart data={cumulativeData}>
              <CartesianGrid stroke={chartGridColor} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: axisColor, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                width={42}
                tick={{ fill: axisColor, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(value) => formatCompactNumber(Number(value))}
              />
              <Tooltip
                content={
                  <CustomTooltip
                    valueFormatter={(value) => formatNumber(value)}
                  />
                }
              />
              <Legend
                wrapperStyle={{ color: "hsl(var(--muted-foreground))" }}
              />
              {loops.map((loop) => (
                <Line
                  isAnimationActive={false}
                  key={loop.loopKey}
                  type="monotone"
                  dataKey={loop.loopKey}
                  name={loop.title}
                  stroke={loop.color}
                  strokeWidth={3}
                  dot={{ r: 4, fill: loop.color, strokeWidth: 0 }}
                  activeDot={{ r: 5 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </ChartCard>
    </div>
  )
}
