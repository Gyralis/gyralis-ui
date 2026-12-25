import "server-only"

import { unstable_cache } from "next/cache"
import {
  defaultDashboardLoopKeys,
  loopDashboardMeta,
} from "@/data/loop-dashboard-meta"
import { env } from "@/env.mjs"
import {
  createPublicClient,
  formatUnits,
  http,
  parseAbi,
  type Chain,
} from "viem"
import { base, gnosis } from "viem/chains"

import archive from "./base-archive.json"
import {
  communityTotals,
  walletRetention,
  type ChainSnapshot,
  type CommunityCoverage,
  type IndexedLoop,
  type Network,
  type WalletTotals,
} from "./community"
import { chartPeriods, completedPeriods } from "./completed-periods"
import {
  HistoryMismatch,
  readEventHistory,
  type EventHistory,
  type IndexedEvent,
} from "./event-history"
import { COMMUNITY_CACHE_SECONDS, networkReader } from "./network-cache"
import type {
  DashboardCurrentPeriodOverview,
  DashboardDistributionByPeriodRow,
  DashboardLoopKey,
  DashboardLoopSummary,
  DashboardMetricByPeriodRow,
  DashboardPageData,
  DashboardPeriodStats,
  DashboardTokenSummary,
  GetDashboardDataOptions,
} from "./types"

const EVENT_PAGE_SIZE = 1000
const DEFAULT_PERIODS_BACK = 7

const loopAbi = parseAbi([
  "function getCurrentPeriod() view returns (uint256)",
  "function getLoopDetails() view returns (address token, uint256 periodLength, uint256 percentPerPeriod, uint256 firstPeriodStart)",
  "function getStreamingCurrentPeriod() view returns (uint256)",
  "function getStreamingLoopDetails() view returns (address token, uint256 periodLength, uint256 percentPerPeriod, uint256 firstPeriodStart)",
])
const erc20Abi = parseAbi([
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
])

const liveLoopSources = {
  rwagmi: {
    subgraphId: "0xe714bc7f58726490a15d2197bcded598223f5319",
    address: "0xe714bc7F58726490a15d2197BCded598223f5319",
    chain: base,
    contractType: "loop",
    fallbackTokenSymbol: "RWAGMI",
    fallbackTokenDecimals: 18,
    payoutTokenAddress: null,
    getEndpoint: () => env.GYRALIS_BASE_SUBGRAPH_URL,
  },
  "true-loopers": {
    subgraphId: "0xb7902fae80eb57abac621dc68eb30ffff42f76f0",
    address: "0xb7902fAE80EB57aBac621dc68eb30FFff42F76F0",
    chain: base,
    contractType: "superLoop",
    fallbackTokenSymbol: "USDCx",
    fallbackTokenDecimals: 18,
    // Indexed payouts use SuperToken units, not the underlying USDC's 6 decimals.
    payoutTokenAddress: null,
    getEndpoint: () => env.GYRALIS_BASE_SUBGRAPH_URL,
  },
  "1hive": {
    subgraphId: "3",
    address: "0x8995641fb3E452bC1359E79A738a6DE556015696",
    chain: gnosis,
    contractType: "loop",
    fallbackTokenSymbol: "HNY",
    fallbackTokenDecimals: 18,
    payoutTokenAddress: null,
    getEndpoint: () => env.GYRALIS_SUBGRAPH_URL,
  },
  blockscout: {
    subgraphId: "4",
    address: "0xaB25dBaFD11b1eb606B2455Eecec67e6746E409b",
    chain: gnosis,
    contractType: "loop",
    fallbackTokenSymbol: "HNY",
    fallbackTokenDecimals: 18,
    payoutTokenAddress: null,
    getEndpoint: () => env.GYRALIS_SUBGRAPH_URL,
  },
  "markee-gardens": {
    subgraphId: "0x213310e1dbd6991cd488ab247c81fad82cd88e7a",
    address: "0x213310e1dbD6991cD488AB247c81faD82CD88E7A",
    chain: base,
    contractType: "superLoop",
    fallbackTokenSymbol: "MARKEE",
    fallbackTokenDecimals: 18,
    payoutTokenAddress: "0xF6627cF19317C33B457f77452876e6e297c4942F",
    getEndpoint: () => env.GYRALIS_BASE_SUBGRAPH_URL,
  },
} as const

type LiveLoopKey = keyof typeof liveLoopSources
type LiveLoopSource = (typeof liveLoopSources)[LiveLoopKey]
interface SubgraphPeriod {
  periodNumber: string
  totalRegisteredUsers: string
  totalClaims: string
  totalPayout: string
}

interface SubgraphLoop {
  id: string
  token: string | null
  registersCount: string
  claimsCount: string
  totalPayout: string
  periods: SubgraphPeriod[]
}

interface LoopSchedule {
  currentPeriod: number
  firstPeriodStart: bigint
  periodLength: bigint
  tokenAddress: string | null
  tokenSymbol: string
  tokenDecimals: number
}

interface LiveLoopData {
  loopKey: DashboardLoopKey
  loop: SubgraphLoop
  history: EventHistory
  schedule: LoopSchedule
}

interface DashboardIndex {
  _meta: {
    deployment: string
    block: { number: number; hash: string; timestamp: number | null }
    hasIndexingErrors: boolean
  }
  previous?: { block: { number: number; hash: string } }
  loops: SubgraphLoop[]
}

function dashboardQuery(checkpoint: boolean) {
  return `
  query Dashboard($loopIds: [ID!]!${checkpoint ? ", $hash: Bytes!" : ""}) {
    _meta { deployment block { number hash timestamp } hasIndexingErrors }
    ${
      checkpoint
        ? "previous: _meta(block: { hash: $hash }) { block { number hash } }"
        : ""
    }
    loops(where: { id_in: $loopIds }, orderBy: id, orderDirection: asc) {
      id
      token
      registersCount
      claimsCount
      totalPayout
      periods(first: 1000, orderBy: periodNumber, orderDirection: asc) {
        periodNumber
        totalRegisteredUsers
        totalClaims
        totalPayout
      }
    }
  }
`
}

function eventQuery(
  entity: "registerEvents" | "claimEvents",
  incremental: boolean
) {
  return `
    query Events($loopId: ID!, $first: Int!, $afterId: ID!, $blockNumber: Int!${
      incremental ? ", $afterBlock: BigInt!" : ""
    }) {
      ${entity}(
        block: { number: $blockNumber }
        first: $first
        orderBy: id
        orderDirection: asc
        where: { loop: $loopId, id_gt: $afterId${
          incremental ? ", blockNumber_gt: $afterBlock" : ""
        } }
      ) {
        id
        periodNumber
        timestamp
        ${entity === "claimEvents" ? "payout" : ""}
        account { id }
      }
    }
  `
}

async function querySubgraph<T>(
  endpoint: string,
  query: string,
  variables: Record<string, unknown>
): Promise<T> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) {
    throw new Error(
      `Dashboard subgraph request failed with status ${response.status}`
    )
  }

  const payload = (await response.json()) as {
    data?: T
    errors?: Array<{ message: string }>
  }
  if (payload.errors?.length || !payload.data) {
    throw new Error(
      payload.errors?.map((error) => error.message).join("; ") ??
        "Dashboard subgraph returned no data"
    )
  }
  return payload.data
}

async function fetchEvents(
  endpoint: string,
  entity: "registerEvents" | "claimEvents",
  loopId: string,
  blockNumber: number,
  expected: number,
  afterBlock?: number
): Promise<IndexedEvent[]> {
  const events: IndexedEvent[] = []
  let afterId = ""

  if (!Number.isSafeInteger(expected) || expected < 0)
    throw new Error("Invalid Loop totals")
  while (events.length < expected) {
    const data = await querySubgraph<Record<typeof entity, IndexedEvent[]>>(
      endpoint,
      eventQuery(entity, afterBlock != null),
      {
        loopId,
        blockNumber,
        first: EVENT_PAGE_SIZE,
        afterId,
        afterBlock: afterBlock?.toString(),
      }
    )
    const page = data[entity]
    if (!page.length) throw new HistoryMismatch("Missing indexed events")
    for (const event of page) {
      if (
        event.id <= afterId ||
        !/^\d+$/.test(event.periodNumber) ||
        !/^\d+$/.test(event.timestamp) ||
        !/^0x[0-9a-f]{40}$/i.test(event.account.id) ||
        (entity === "claimEvents" && !/^\d+$/.test(event.payout ?? ""))
      )
        throw new HistoryMismatch("Invalid indexed event")
      afterId = event.id
      events.push(event)
    }
  }
  if (events.length !== expected)
    throw new HistoryMismatch("Event count mismatch")
  return events
}

type TokenMetadataCache = Map<
  string,
  Promise<[PromiseSettledResult<string>, PromiseSettledResult<number>]>
>

async function fetchLoopSchedule(
  metadata: TokenMetadataCache,
  source: LiveLoopSource,
  fallbackPeriod: number,
  fallbackToken: string | null
): Promise<LoopSchedule> {
  const client = createPublicClient({
    chain: source.chain as Chain,
    transport: http(
      source.chain.id === base.id
        ? env.BASE_RPC_URL ?? env.NEXT_PUBLIC_BASE_RPC_URL
        : undefined
    ),
  })
  const currentPeriodFunction =
    source.contractType === "superLoop"
      ? "getStreamingCurrentPeriod"
      : "getCurrentPeriod"
  const detailsFunction =
    source.contractType === "superLoop"
      ? "getStreamingLoopDetails"
      : "getLoopDetails"

  try {
    const [currentPeriod, details] = await Promise.all([
      client.readContract({
        address: source.address,
        abi: loopAbi,
        functionName: currentPeriodFunction,
      }),
      client.readContract({
        address: source.address,
        abi: loopAbi,
        functionName: detailsFunction,
      }),
    ])
    const tokenAddress = source.payoutTokenAddress ?? details[0]
    const key = `${source.chain.id}:${tokenAddress.toLowerCase()}`
    let pending = metadata.get(key)
    if (!pending) {
      pending = Promise.allSettled([
        client.readContract({
          address: tokenAddress,
          abi: erc20Abi,
          functionName: "symbol",
        }),
        client.readContract({
          address: tokenAddress,
          abi: erc20Abi,
          functionName: "decimals",
        }),
      ])
      metadata.set(key, pending)
    }
    const [tokenSymbolResult, tokenDecimalsResult] = await pending
    const tokenSymbol =
      tokenSymbolResult.status === "fulfilled"
        ? tokenSymbolResult.value
        : source.fallbackTokenSymbol
    const tokenDecimals =
      tokenDecimalsResult.status === "fulfilled"
        ? tokenDecimalsResult.value
        : source.fallbackTokenDecimals

    if (
      tokenSymbolResult.status === "rejected" ||
      tokenDecimalsResult.status === "rejected"
    ) {
      console.warn(
        `[dashboard] using fallback token metadata for ${tokenAddress}`
      )
    }

    return {
      currentPeriod: Number(currentPeriod),
      firstPeriodStart: details[3],
      periodLength: details[1],
      tokenAddress,
      tokenSymbol,
      tokenDecimals,
    }
  } catch (error) {
    console.error(
      `[dashboard] failed to read schedule for ${source.address}`,
      error instanceof Error ? error.message : error
    )
    return {
      currentPeriod: fallbackPeriod,
      firstPeriodStart: 0n,
      periodLength: 0n,
      tokenAddress: fallbackToken,
      tokenSymbol: source.fallbackTokenSymbol,
      tokenDecimals: source.fallbackTokenDecimals,
    }
  }
}

function percent(numerator: number, denominator: number): number | null {
  if (denominator === 0) return null
  return Number(((numerator / denominator) * 100).toFixed(2))
}

function periodWindow(schedule: LoopSchedule, period: number) {
  if (schedule.firstPeriodStart === 0n || schedule.periodLength === 0n) {
    return { start: null, end: null }
  }
  const start =
    schedule.firstPeriodStart + BigInt(period) * schedule.periodLength
  const end = start + schedule.periodLength
  return {
    start: new Date(Number(start) * 1000),
    end: new Date(Number(end) * 1000),
  }
}

const shortDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
})
const longDate = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
})

function buildPeriodStats(data: LiveLoopData): DashboardPeriodStats[] {
  let cumulativeUniqueUsers = 0
  const newUsersByPeriod = new Map<number, number>()
  for (const period of Object.values(data.history.firstRegistrationPeriods)) {
    newUsersByPeriod.set(period, (newUsersByPeriod.get(period) ?? 0) + 1)
  }

  return data.loop.periods
    .filter(
      (period) => Number(period.periodNumber) <= data.schedule.currentPeriod
    )
    .sort((a, b) => Number(a.periodNumber) - Number(b.periodNumber))
    .map((period) => {
      const periodNumber = Number(period.periodNumber)
      const registrations = Number(period.totalRegisteredUsers)
      const claims = Number(period.totalClaims)
      const claimedRaw = BigInt(period.totalPayout)
      const payoutPerUser = claims > 0 ? claimedRaw / BigInt(claims) : 0n
      const distributedRaw = payoutPerUser * BigInt(registrations)
      const unclaimedRaw =
        distributedRaw > claimedRaw ? distributedRaw - claimedRaw : 0n
      const newUsers = newUsersByPeriod.get(periodNumber) ?? 0
      cumulativeUniqueUsers += newUsers
      const window = periodWindow(data.schedule, periodNumber)

      return {
        period: periodNumber,
        periodStartUtc: window.start?.toUTCString() ?? null,
        periodEndUtc: window.end?.toUTCString() ?? null,
        periodEndedAtUnix: window.end
          ? Math.floor(window.end.getTime() / 1000).toString()
          : null,
        periodEndedShortLabel: window.end ? shortDate.format(window.end) : null,
        periodEndedLongLabel: window.end ? longDate.format(window.end) : null,
        registeredUserCount: registrations,
        claimEventCount: claims,
        claimRatePercent: percent(claims, registrations),
        totalRegisteredAmount: formatUnits(
          distributedRaw,
          data.schedule.tokenDecimals
        ),
        totalClaimedAmount: formatUnits(
          claimedRaw,
          data.schedule.tokenDecimals
        ),
        totalUnclaimedAmount: formatUnits(
          unclaimedRaw,
          data.schedule.tokenDecimals
        ),
        newUserCount: newUsers,
        cumulativeUniqueUserCount: cumulativeUniqueUsers,
      }
    })
}

function sumAmounts(
  periods: DashboardPeriodStats[],
  key: "totalRegisteredAmount" | "totalClaimedAmount" | "totalUnclaimedAmount"
) {
  return sumDecimalAmounts(periods.map((period) => period[key] ?? "0"))
}

function sumDecimalAmounts(amounts: string[]): string {
  const decimals = amounts.reduce(
    (maximum, amount) => Math.max(maximum, amount.split(".")[1]?.length ?? 0),
    0
  )
  const total = amounts.reduce((sum, amount) => {
    const [integer = "0", fraction = ""] = amount.split(".")
    return sum + BigInt(`${integer}${fraction.padEnd(decimals, "0")}`)
  }, 0n)
  if (decimals === 0) return total.toString()

  const padded = total.toString().padStart(decimals + 1, "0")
  const integer = padded.slice(0, -decimals)
  const fraction = padded.slice(-decimals).replace(/0+$/, "")
  return fraction ? `${integer}.${fraction}` : integer
}

function buildLoopSummary(data: LiveLoopData): DashboardLoopSummary {
  const periods = buildPeriodStats(data)
  const registered = Object.keys(data.history.firstRegistrationPeriods)
  const claimed = new Set(Object.keys(data.history.claims))
  const registrations = Number(data.loop.registersCount)
  const claims = Number(data.loop.claimsCount)
  const totalDistributedAmount = sumAmounts(periods, "totalRegisteredAmount")
  const totalClaimedAmount = formatUnits(
    BigInt(data.loop.totalPayout),
    data.schedule.tokenDecimals
  )
  const totalUnclaimedAmount = sumAmounts(periods, "totalUnclaimedAmount")
  const latestTimestamp = data.history.latestTimestamp

  return {
    loopKey: data.loopKey,
    meta: loopDashboardMeta[data.loopKey],
    currentPeriod: data.schedule.currentPeriod,
    lastProcessedPeriod: data.schedule.currentPeriod,
    uniqueUserCount: registered.length,
    uniqueClaimUserCount: claimed.size,
    registeredButNeverClaimedCount: registered.filter(
      (wallet) => !claimed.has(wallet)
    ).length,
    claimParticipationRatePercent: percent(claims, registrations),
    totalRegistrationsCount: registrations,
    totalClaimsCount: claims,
    totalDistributedAmount,
    totalClaimedAmount,
    totalUnclaimedAmount,
    claimedAmountRatePercent: percent(
      Number(totalClaimedAmount),
      Number(totalDistributedAmount)
    ),
    periods,
    currentPeriodStats:
      periods.find((period) => period.period === data.schedule.currentPeriod) ??
      null,
    updatedAt: latestTimestamp
      ? new Date(latestTimestamp * 1000).toISOString()
      : null,
  }
}

function buildMetricRows(
  loops: DashboardLoopSummary[],
  periods: number[],
  select: (period: DashboardPeriodStats) => number | null
): DashboardMetricByPeriodRow[] {
  return periods.map((periodNumber) => {
    const reference = loops
      .flatMap((loop) => loop.periods)
      .find((period) => period.period === periodNumber)
    return {
      period: periodNumber,
      periodEndedAtUnix: reference?.periodEndedAtUnix ?? null,
      periodEndedShortLabel: reference?.periodEndedShortLabel ?? null,
      periodEndedLongLabel: reference?.periodEndedLongLabel ?? null,
      values: Object.fromEntries(
        loops.map((loop) => {
          const period = loop.periods.find(
            (item) => item.period === periodNumber
          )
          return [loop.loopKey, period ? select(period) : null]
        })
      ),
    }
  })
}

function buildDistributionRows(
  loops: DashboardLoopSummary[],
  periods: number[]
): DashboardDistributionByPeriodRow[] {
  return periods.flatMap((periodNumber) =>
    loops.map((loop) => {
      const period = loop.periods.find((item) => item.period === periodNumber)
      return {
        period: periodNumber,
        periodEndedAtUnix: period?.periodEndedAtUnix ?? null,
        periodEndedShortLabel: period?.periodEndedShortLabel ?? null,
        periodEndedLongLabel: period?.periodEndedLongLabel ?? null,
        loopKey: loop.loopKey,
        loopName: loop.meta.title,
        tokenSymbol: loop.meta.tokenSymbol,
        distributedAmount: period?.totalRegisteredAmount ?? null,
        claimedAmount: period?.totalClaimedAmount ?? null,
        unclaimedAmount: period?.totalUnclaimedAmount ?? null,
      }
    })
  )
}

function buildCurrentPeriodOverview(
  loops: DashboardLoopSummary[],
  currentPeriod: number | null
): DashboardCurrentPeriodOverview | null {
  if (currentPeriod == null) return null
  const periods = loops
    .map((loop) =>
      loop.periods.find((period) => period.period === currentPeriod)
    )
    .filter((period): period is DashboardPeriodStats => period != null)
  if (!periods.length) return null
  const registrations = periods.reduce(
    (sum, period) => sum + period.registeredUserCount,
    0
  )
  const claims = periods.reduce(
    (sum, period) => sum + period.claimEventCount,
    0
  )
  return {
    period: currentPeriod,
    periodEndedAtUnix: periods[0]?.periodEndedAtUnix ?? null,
    periodEndedShortLabel: periods[0]?.periodEndedShortLabel ?? null,
    periodEndedLongLabel: periods[0]?.periodEndedLongLabel ?? null,
    registrations,
    claims,
    claimRatePercent: percent(claims, registrations),
    distributedAmount: sumAmounts(periods, "totalRegisteredAmount"),
    claimedAmount: sumAmounts(periods, "totalClaimedAmount"),
    unclaimedAmount: sumAmounts(periods, "totalUnclaimedAmount"),
  }
}

// Last verified public Base aggregates, used only when both the index and
// the server cache are unavailable. This archive contains no wallet lists.
function archivedBase(): ChainSnapshot {
  return {
    ...archive.snapshot,
    network: "Base",
    loops: archive.snapshot.loops.map((entry) => {
      const loopKey = entry.summary.loopKey as DashboardLoopKey
      return {
        ...entry,
        summary: {
          ...entry.summary,
          loopKey,
          meta: loopDashboardMeta[loopKey],
        },
      }
    }),
  }
}

async function loadNetwork(
  network: Network,
  previous?: ChainSnapshot
): Promise<ChainSnapshot> {
  const chain = network === "Base" ? base : gnosis
  const loopKeys = defaultDashboardLoopKeys.filter(
    (key) => liveLoopSources[key].chain.id === chain.id
  )
  const endpoint = liveLoopSources[loopKeys[0]].getEndpoint()
  if (
    !endpoint ||
    (network === "Gnosis" && env.GYRALIS_SUBGRAPH_CHAIN_ID !== gnosis.id)
  )
    throw new Error("Missing network index")
  const loopIds = loopKeys.map((key) => liveLoopSources[key].subgraphId)
  // Check the prior block against this deployment before reusing wallet history.
  // A missing checkpoint (e.g. after a reorg) falls back to a clean read.
  const fullIndex = () =>
    querySubgraph<DashboardIndex>(endpoint, dashboardQuery(false), { loopIds })
  const dashboard = previous?.blockHash
    ? await querySubgraph<DashboardIndex>(endpoint, dashboardQuery(true), {
        loopIds,
        hash: previous.blockHash,
      }).catch((error: unknown) => {
        // An unavailable checkpoint can follow a reorg. A transport failure
        // should leave the previous snapshot in place until the next refresh.
        if (
          error instanceof Error &&
          /(?:block|hash).*(?:not found|unknown|missing|not available)|(?:unknown|missing|no) block/i.test(
            error.message
          )
        )
          return fullIndex()
        throw error
      })
    : await fullIndex()
  const checkpoint =
    previous?.blockHash &&
    previous.deployment === dashboard._meta.deployment &&
    previous.blockNumber === dashboard.previous?.block.number &&
    previous.blockHash === dashboard.previous.block.hash
      ? previous
      : undefined
  const blockNumber = dashboard._meta.block.number
  if (
    dashboard._meta.hasIndexingErrors !== false ||
    !Number.isSafeInteger(blockNumber) ||
    blockNumber < (previous?.blockNumber ?? 0)
  )
    throw new Error("Invalid indexed block")
  const metadata: TokenMetadataCache = new Map()
  const loops = await Promise.all(
    loopKeys.map(async (loopKey): Promise<IndexedLoop> => {
      const source = liveLoopSources[loopKey]
      const loop = dashboard.loops.find(
        (item) => item.id.toLowerCase() === source.subgraphId
      )
      if (!loop) throw new Error("Incomplete Loop index")
      const fallbackPeriod = loop.periods.reduce(
        (latest, period) =>
          Number(period.totalClaims) > 0
            ? Math.max(latest, Number(period.periodNumber))
            : latest,
        0
      )
      const priorLoop = checkpoint?.loops.find(
        (item) => item.summary.loopKey === loopKey
      )
      const [history, schedule] = await Promise.all([
        readEventHistory(
          loop,
          (entity, expected, after) =>
            fetchEvents(
              endpoint,
              entity,
              loop.id,
              blockNumber,
              expected,
              after
            ),
          checkpoint && priorLoop
            ? { block: checkpoint.blockNumber, loop: priorLoop }
            : undefined
        ),
        fetchLoopSchedule(metadata, source, fallbackPeriod, loop.token),
      ])
      return {
        summary: buildLoopSummary({ loopKey, loop, history, schedule }),
        registrations: Object.keys(history.firstRegistrationPeriods),
        firstRegistrationPeriods: history.firstRegistrationPeriods,
        claims: history.claims,
        lastActivityByWallet: history.lastActivityByWallet,
        tokenAddress: schedule.tokenAddress,
        tokenSymbol: schedule.tokenSymbol,
        tokenDecimals: schedule.tokenDecimals,
      }
    })
  )
  return {
    network,
    chainId: chain.id,
    blockNumber,
    blockHash: dashboard._meta.block.hash,
    blockTimestamp: dashboard._meta.block.timestamp ?? undefined,
    deployment: dashboard._meta.deployment,
    checkedAt: new Date().toISOString(),
    loops,
  }
}

// Keep failed refreshes out of the Data Cache. A failed index cannot evict
// either its own verified history or the other network's newer snapshot.
const refreshNetwork = networkReader(loadNetwork)
const cachedNetwork = unstable_cache(
  async (network: Network) => refreshNetwork(network),
  ["community-by-chain-v2"],
  { revalidate: COMMUNITY_CACHE_SECONDS }
)

async function getCommunityData(
  options: GetDashboardDataOptions = {},
  address?: string
) {
  const requested = options.loopKeys?.length
    ? options.loopKeys
    : defaultDashboardLoopKeys
  const keys = requested.filter(
    (key) =>
      loopDashboardMeta[key]?.isVisibleInDashboard && key in liveLoopSources
  )
  const wanted = [
    ...new Set(keys.map((key) => liveLoopSources[key].chain.name)),
  ]
  const results = await Promise.allSettled(
    wanted.map((network) => cachedNetwork(network))
  )
  const snapshots: ChainSnapshot[] = results.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : []
  )
  // A new server instance can reuse the checkpoint warmed by the shared Data Cache.
  for (const snapshot of snapshots) refreshNetwork.remember(snapshot)
  const unavailable: Network[] = []
  let legacy: WalletTotals | undefined
  for (const [index, result] of results.entries()) {
    if (result.status === "fulfilled") continue
    const network = wanted[index]
    if (network === "Base") {
      const saved = archivedBase()
      const archivedKeys = saved.loops.map((loop) => loop.summary.loopKey)
      const completeRoster =
        keys.length === archivedKeys.length + 2 &&
        [...archivedKeys, "1hive", "blockscout"].every((key) =>
          keys.includes(key as DashboardLoopKey)
        )
      if (
        (keys.length === 1 && archivedKeys.includes(keys[0])) ||
        (completeRoster && snapshots.some((s) => s.network === "Gnosis"))
      ) {
        snapshots.push(saved)
        if (completeRoster) legacy = archive.totals
        continue
      }
    }
    unavailable.push(network)
  }
  const loops = snapshots
    .flatMap((s) => s.loops)
    .filter((loop) => keys.includes(loop.summary.loopKey))
  const totals = communityTotals(loops, legacy, address)
  const coverage: CommunityCoverage = {
    networks: snapshots.map((s) => s.network),
    checkedAt: snapshots
      .map((s) => s.checkedAt)
      .sort()
      .at(-1)!,
    cached: snapshots
      .filter(
        (s) =>
          Date.now() - Date.parse(s.checkedAt) >= COMMUNITY_CACHE_SECONDS * 1000
      )
      .map(({ network, checkedAt }) => ({ network, checkedAt })),
    unavailable,
    walletCountAsOf: legacy?.checkedAt,
  }
  const indexedBlocks = snapshots.map((s) => ({
    chainId: s.chainId,
    chainName: s.network,
    blockNumber: s.blockNumber,
    hasIndexingErrors: false,
  }))
  const cutoffs = new Map(
    snapshots.map((snapshot) => [
      snapshot.network,
      snapshot.blockTimestamp ?? Date.parse(snapshot.checkedAt) / 1000,
    ])
  )
  return { loops, totals, coverage, indexedBlocks, cutoffs }
}

export async function getCommunityStats(address?: string) {
  const { totals, coverage } = await getCommunityData({}, address)
  const { claims, registrations, loopers, claimers, hny, personal } = totals
  return {
    ...coverage,
    claims,
    registrations,
    loopers,
    claimers,
    hny,
    personal,
  }
}

export async function getDashboardPageData(
  options: GetDashboardDataOptions = {}
): Promise<DashboardPageData> {
  const { loops, totals, coverage, indexedBlocks, cutoffs } =
    await getCommunityData(options)
  const loopSummaries = loops.map((loop) => loop.summary)
  // Period numbers and cadences are chain-specific. The comparative charts stay
  // on the Gnosis cohort while all loop cards and claim totals are cross-chain.
  const closedLoops = loopSummaries.map((loop) => ({
    ...loop,
    periods: completedPeriods(
      loop,
      cutoffs.get(loop.meta.chainName as Network) ?? 0
    ),
  }))
  const chartLoopSummaries = closedLoops.filter(
    (loop) => loop.meta.chainName === "Gnosis"
  )
  const maxPeriod = chartLoopSummaries.reduce(
    (latest, loop) => Math.max(latest, loop.lastProcessedPeriod ?? 0),
    0
  )
  const periodsBack = options.periodsBack ?? DEFAULT_PERIODS_BACK
  const periods = chartPeriods(chartLoopSummaries, periodsBack)
  const { claims: totalClaims, registrations: totalRegistrations } = totals
  const tokenSummaryMap = new Map<
    string,
    DashboardTokenSummary & {
      distributed: string
      claimed: string
      unclaimed: string
    }
  >()
  for (const { summary, tokenAddress, tokenSymbol, tokenDecimals } of loops) {
    const tokenKey = `${summary.meta.chainName}:${(
      tokenAddress ?? tokenSymbol
    ).toLowerCase()}`
    const current = tokenSummaryMap.get(tokenKey) ?? {
      tokenAddress,
      tokenSymbol,
      tokenDecimals,
      totalDistributedAmount: "0",
      totalClaimedAmount: "0",
      totalUnclaimedAmount: "0",
      claimedAmountRatePercent: null,
      distributed: "0",
      claimed: "0",
      unclaimed: "0",
    }
    current.distributed = sumDecimalAmounts([
      current.distributed,
      summary.totalDistributedAmount ?? "0",
    ])
    current.claimed = sumDecimalAmounts([
      current.claimed,
      summary.totalClaimedAmount ?? "0",
    ])
    current.unclaimed = sumDecimalAmounts([
      current.unclaimed,
      summary.totalUnclaimedAmount ?? "0",
    ])
    tokenSummaryMap.set(tokenKey, current)
  }
  const tokenSummaries: DashboardTokenSummary[] = [...tokenSummaryMap.values()]
    .map(({ distributed, claimed, unclaimed, ...token }) => ({
      ...token,
      totalDistributedAmount: distributed,
      totalClaimedAmount: claimed,
      totalUnclaimedAmount: unclaimed,
      claimedAmountRatePercent: percent(Number(claimed), Number(distributed)),
    }))
    .sort((a, b) => (a.tokenSymbol ?? "").localeCompare(b.tokenSymbol ?? ""))
  const aggregateToken = tokenSummaries.length === 1 ? tokenSummaries[0] : null
  const generatedAt =
    loopSummaries
      .map((loop) => loop.updatedAt)
      .filter((value): value is string => value != null)
      .sort()
      .at(-1) ?? null

  return {
    generatedAt,
    indexedBlocks,
    coverage,
    filters: {
      selectedLoopKeys: loopSummaries.map((loop) => loop.loopKey),
      availableLoopKeys: loopSummaries.map((loop) => loop.loopKey),
      availablePeriodRange: {
        min: periods[0] ?? null,
        max: periods.at(-1) ?? null,
      },
      periodsBack,
    },
    overview: {
      retention: walletRetention(loops),
      claimedHny: totals.hny,
      globalUniqueRegisteredUsers: totals.loopers,
      globalUniqueClaimUsers: totals.claimers,
      walletConversionPercent: totals.walletConversionPercent,
      globalRegisteredButNeverClaimedUsers: totals.registeredOnly,
      totalRegistrations,
      totalClaims,
      claimParticipationRatePercent: percent(totalClaims, totalRegistrations),
      totalDistributedAmount: aggregateToken?.totalDistributedAmount ?? null,
      totalClaimedAmount: aggregateToken?.totalClaimedAmount ?? null,
      totalUnclaimedAmount: aggregateToken?.totalUnclaimedAmount ?? null,
      claimedAmountRatePercent:
        aggregateToken?.claimedAmountRatePercent ?? null,
      currentPeriod: maxPeriod,
      newUsersThisPeriod: chartLoopSummaries.reduce(
        (sum, loop) => sum + (loop.currentPeriodStats?.newUserCount ?? 0),
        0
      ),
    },
    currentPeriodOverview: buildCurrentPeriodOverview(
      loopSummaries.filter((loop) => loop.meta.chainName === "Gnosis"),
      maxPeriod
    ),
    loopSummaries,
    tokenSummaries,
    charts: {
      periods,
      registrationsByPeriod: buildMetricRows(
        chartLoopSummaries,
        periods,
        (period) => period.registeredUserCount
      ),
      claimsByPeriod: buildMetricRows(
        chartLoopSummaries,
        periods,
        (period) => period.claimEventCount
      ),
      claimRateByPeriod: buildMetricRows(
        chartLoopSummaries,
        periods,
        (period) => period.claimRatePercent
      ),
      cumulativeUniqueUsersByPeriod: buildMetricRows(
        chartLoopSummaries,
        periods,
        (period) => period.cumulativeUniqueUserCount
      ),
      distributionByPeriod: buildDistributionRows(chartLoopSummaries, periods),
    },
    tables: {
      loopSummary: loopSummaries.map((loop) => ({
        loopKey: loop.loopKey,
        loopName: loop.meta.title,
        uniqueUsers: loop.uniqueUserCount,
        uniqueClaimUsers: loop.uniqueClaimUserCount,
        registeredButNeverClaimedCount: loop.registeredButNeverClaimedCount,
        totalRegistrations: loop.totalRegistrationsCount,
        totalClaims: loop.totalClaimsCount,
        claimParticipationRatePercent: loop.claimParticipationRatePercent,
        totalDistributedAmount: loop.totalDistributedAmount,
        totalClaimedAmount: loop.totalClaimedAmount,
        totalUnclaimedAmount: loop.totalUnclaimedAmount,
        claimedAmountRatePercent: loop.claimedAmountRatePercent,
      })),
      periodSummary: closedLoops.flatMap((loop) =>
        (loop.meta.chainName === "Gnosis"
          ? loop.periods.filter((entry) => periods.includes(entry.period))
          : loop.periods.slice(-periodsBack)
        ).map((period) => {
          return {
            period: period.period,
            periodEndedAtUnix: period.periodEndedAtUnix,
            periodEndedShortLabel: period.periodEndedShortLabel,
            periodEndedLongLabel: period.periodEndedLongLabel,
            loopKey: loop.loopKey,
            loopName: loop.meta.title,
            tokenSymbol: loop.meta.tokenSymbol,
            registrations: period.registeredUserCount,
            claims: period.claimEventCount,
            claimRatePercent: period.claimRatePercent,
            distributedAmount: period.totalRegisteredAmount,
            claimedAmount: period.totalClaimedAmount,
            unclaimedAmount: period.totalUnclaimedAmount,
            newUsers: period.newUserCount,
          }
        })
      ),
    },
  }
}
