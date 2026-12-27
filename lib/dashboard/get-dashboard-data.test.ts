import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { readEventHistory, type IndexedEvent } from "./event-history"
import { COMMUNITY_CACHE_SECONDS } from "./network-cache"

vi.mock("server-only", () => ({}))
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }))
vi.mock("@/env.mjs", () => ({
  env: {
    GYRALIS_SUBGRAPH_URL: "gnosis",
    GYRALIS_BASE_SUBGRAPH_URL: "base",
    GYRALIS_SUBGRAPH_CHAIN_ID: 100,
  },
}))

const tokenRead = vi.hoisted(() => vi.fn())
vi.mock("viem", async (importOriginal) => {
  const viem = await importOriginal<typeof import("viem")>()
  return {
    ...viem,
    createPublicClient: () => ({
      readContract: ({
        functionName,
        address,
      }: {
        functionName: string
        address: string
      }) => {
        if (functionName === "symbol" || functionName === "decimals")
          tokenRead(address, functionName)
        if (functionName === "symbol") return Promise.resolve("HNY")
        if (functionName === "decimals") return Promise.resolve(18)
        if (functionName.endsWith("CurrentPeriod")) return Promise.resolve(9n)
        return Promise.resolve([
          "0x123",
          100n,
          0n,
          address.startsWith("0x899") ? 1n : 6n,
        ])
      },
    }),
  }
})

const a = "0x" + "a".repeat(40)
const b = "0x" + "b".repeat(40)
const event = (id: string, wallet: string, period: number): IndexedEvent => ({
  id,
  account: { id: wallet },
  periodNumber: String(period),
  timestamp: String(period * 100),
  payout: "1",
})

function mockIndex() {
  let block = 10
  let cutoff = 1003
  let deployment = "initial"
  let online = false
  let changed = false
  let failDelta = false
  const events = vi.fn()
  const respond = (data: unknown) => Response.json({ data })
  vi.stubGlobal("fetch", (url: string, options: { body: string }) => {
    const { query, variables } = JSON.parse(options.body) as {
      query: string
      variables: {
        loopIds: string[]
        loopId: string
        afterBlock?: string
        hash?: string
      }
    }
    if (url === "base" && !online)
      return Response.json({ errors: [{ message: "offline" }] })
    if (query.includes("query Dashboard")) {
      return respond({
        _meta: {
          hasIndexingErrors: false,
          deployment,
          block: { number: block, hash: `h${block}`, timestamp: cutoff },
        },
        previous: variables.hash
          ? {
              block: {
                number: Number(variables.hash.slice(1)),
                hash: variables.hash,
              },
            }
          : undefined,
        loops: variables.loopIds.map((id) => ({
          id,
          token: "0x123",
          registersCount: "2",
          claimsCount: changed && id === "3" ? "2" : "1",
          totalPayout: changed && id === "3" ? "2" : "1",
          periods: Array.from({ length: 10 }, (_, i) => ({
            periodNumber: String(i),
            totalRegisteredUsers: "2",
            totalClaims: "1",
            totalPayout: "1",
          })).filter((p) => id !== "3" || p.periodNumber !== "6"),
        })),
      })
    }
    const entity = query.includes("registerEvents")
      ? "registerEvents"
      : "claimEvents"
    events(variables.loopId, entity, variables.afterBlock)
    if (failDelta && variables.afterBlock) throw new Error("Timed out")
    if (variables.afterBlock) expect(query).toContain("blockNumber_gt")
    const all =
      entity === "registerEvents"
        ? [event("r1", a, 1), event("r2", b, 3)]
        : [event("c1", a, 1)]
    if (changed && variables.loopId === "3" && entity === "claimEvents")
      all.push(event("c2", b, 9))
    return respond({ [entity]: variables.afterBlock ? all.slice(1) : all })
  })
  return {
    events,
    fail() {
      failDelta = true
    },
    advance(
      options: { claim?: boolean; redeploy?: boolean; base?: boolean } = {}
    ) {
      block++
      cutoff = 1006
      if (options.claim) changed = true
      if (options.base) online = true
      if (options.redeploy) deployment = "new"
      vi.advanceTimersByTime(COMMUNITY_CACHE_SECONDS * 1000)
      events.mockClear()
    },
  }
}

describe("Shared Dashboard and Milestones snapshots", () => {
  beforeEach(() => {
    vi.resetModules()
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-12-19"))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })
  it("includes only seven shared closed periods and keeps live counts independent", async () => {
    const index = mockIndex()
    const { getDashboardPageData } = await import("./get-dashboard-data")
    const options = {
      loopKeys: ["1hive", "blockscout"] as ("1hive" | "blockscout")[],
    }
    const first = await getDashboardPageData(options)
    expect(first.charts.periods).toEqual([1, 2, 3, 4, 5, 7, 8])
    expect(first.tables.periodSummary).toHaveLength(14)
    expect(first.tables.periodSummary.every((row) => row.period < 9)).toBe(true)
    expect(first.currentPeriodOverview?.period).toBe(9)
    expect(first.overview.totalClaims).toBe(2)
    expect(index.events).toHaveBeenCalledTimes(4)
    index.advance()
    const closed = await getDashboardPageData(options)
    expect(closed.charts.periods).toEqual([2, 3, 4, 5, 7, 8, 9])
    expect(index.events).not.toHaveBeenCalled()
  })
  it("shares token metadata and retains snapshots on transient delta errors", async () => {
    const index = mockIndex()
    tokenRead.mockClear()
    const { getDashboardPageData } = await import("./get-dashboard-data")
    const get = () =>
      getDashboardPageData({ loopKeys: ["1hive", "blockscout"] })
    const before = await get()
    expect(tokenRead.mock.calls).toEqual([
      ["0x123", "symbol"],
      ["0x123", "decimals"],
    ])
    index.advance({ claim: true })
    index.fail()
    expect((await get()).overview).toEqual(before.overview)
    expect(index.events.mock.calls).toEqual([["3", "claimEvents", "10"]])
  })
  it("replays only new events, then rebuilds when the deployment changes", async () => {
    const index = mockIndex()
    const { getDashboardPageData } = await import("./get-dashboard-data")
    const get = () =>
      getDashboardPageData({ loopKeys: ["1hive", "blockscout"] })
    expect((await get()).overview.walletConversionPercent).toBe(50)
    index.advance({ claim: true })
    const incremental = await get()
    expect(index.events.mock.calls).toEqual([["3", "claimEvents", "10"]])
    expect(incremental.overview).toMatchObject({
      totalClaims: 3,
      walletConversionPercent: 100,
      claimParticipationRatePercent: 75,
    })
    index.advance({ redeploy: true })
    const rebuilt = await get()
    expect(index.events).toHaveBeenCalledTimes(4)
    expect(rebuilt.overview).toEqual(incremental.overview)
    expect(rebuilt.charts).toEqual(incremental.charts)
  })
  it("retains dated Base history on cold start and replaces it with indexed data on recovery", async () => {
    const index = mockIndex()
    const { getDashboardPageData, getCommunityStats } = await import(
      "./get-dashboard-data"
    )
    const page = await getDashboardPageData()
    const stats = await getCommunityStats()
    expect(page.overview.totalClaims).toBe(2748)
    expect(page.overview.retention?.networks).toEqual(["Gnosis"])
    expect(stats.claims).toBe(page.overview.totalClaims)
    expect(stats.loopers).toBe(page.overview.globalUniqueRegisteredUsers)
    expect(stats.walletCountAsOf).toContain("2026-11-30")
    expect(page.overview.walletConversionPercent).toBeNull()
    index.advance({ base: true })
    const fresh = await getCommunityStats()
    expect(fresh.walletCountAsOf).toBeUndefined()
    expect(fresh).toMatchObject({
      loopers: 2,
      claimers: 1,
      claims: 5,
      cached: [],
    })
  })
  it("rejects a history with mismatched payout totals", async () => {
    await expect(
      readEventHistory(
        { registersCount: "0", claimsCount: "1", totalPayout: "2" },
        () => Promise.resolve([event("c1", a, 1)])
      )
    ).rejects.toThrow("do not reconcile")
  })
})
