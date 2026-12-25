import { afterEach, describe, expect, it, vi } from "vitest"

import {
  communityTotals,
  coverageNote,
  walletRetention,
  type ChainSnapshot,
  type IndexedLoop,
} from "./community"
import { COMMUNITY_CACHE_SECONDS, networkReader } from "./network-cache"

function loop(wallet: string, payout: string, network = "Gnosis"): IndexedLoop {
  return {
    summary: {
      totalRegistrationsCount: 3,
      totalClaimsCount: 2,
      meta: {
        chainName: network,
        tokenSymbol: network === "Gnosis" ? "HNY" : "USDCx",
      },
    } as IndexedLoop["summary"],
    registrations: [wallet, "registeredOnly"],
    claims: { [wallet]: { count: 2, payout } },
    tokenDecimals: 18,
    tokenAddress: null,
    tokenSymbol: network === "Gnosis" ? "HNY" : "USDCx",
  }
}
const gnosis = loop("abc", "199853800000000000000")
const base = loop("ABC", "3000000000000000000", "Base")
describe("Dashboard and Milestones totals", () => {
  it("includes registered-only wallets and deduplicates addresses across networks", () => {
    expect(communityTotals([gnosis, base], undefined, "ABC")).toMatchObject({
      claims: 4,
      registrations: 6,
      loopers: 2,
      claimers: 1,
      walletConversionPercent: 50,
      registeredOnly: 1,
      hny: 199.853,
      personal: { claims: 4, loops: 2, hny: 199.853 },
    })
  })
  it("counts only registered claimers, even with unmatched wallets", () => {
    const extra = { ...loop("other", "0"), registrations: ["ABC"] }
    expect(communityTotals([gnosis, extra])).toMatchObject({
      loopers: 2,
      claimers: 2,
      registeredOnly: 1,
      walletConversionPercent: 50,
    })
    expect(
      communityTotals([{ ...extra, registrations: [] }]).walletConversionPercent
    ).toBeNull()
  })
  it("adds claimed HNY in token units before truncating and excludes Base payouts", () => {
    expect(
      communityTotals([gnosis, loop("def", "218523800000000000000"), base]).hny
    ).toBe(418.377)
    expect(communityTotals([loop("abc", "499999999999999999999")]).hny).toBe(
      499.999
    )
  })
  it("keeps old cross-network wallet totals when a migrated snapshot lacks addresses", () => {
    const old = { ...base, registrations: null, claims: null }
    expect(
      communityTotals(
        [gnosis, old],
        { registered: 241, claimed: 183, checkedAt: "2026-11-30" },
        "ABC"
      )
    ).toMatchObject({
      loopers: 241,
      claimers: 183,
      claims: 4,
      personal: null,
      walletConversionPercent: null,
      registeredOnly: null,
    })
    expect(() => communityTotals([gnosis, old])).toThrow()
  })
  it("shows the date of the migrated wallet counts and cached network once", () => {
    const checkedAt = "2026-11-30T19:10:02.000Z"
    expect(
      coverageNote({
        checkedAt,
        networks: ["Gnosis", "Base"],
        cached: [{ network: "Base", checkedAt }],
        unavailable: [],
        walletCountAsOf: checkedAt,
      })
    ).toBe("Base activity and unique wallet counts are from Nov 30, 2026.")
  })
  it("distinguishes missing data from zero", () => {
    expect(() => communityTotals([])).toThrow()
    expect(communityTotals([base]).hny).toBeNull()
    expect(communityTotals([gnosis]).personal).toBeNull()
    expect(communityTotals([gnosis], undefined, "def").personal?.claims).toBe(0)
  })
})
describe("Network refreshes", () => {
  afterEach(() => {
    vi.useRealTimers()
  })
  it("seeds a cold instance from a persisted snapshot and retains it on an outage", async () => {
    const cached: ChainSnapshot = {
      network: "Base",
      chainId: 8453,
      blockNumber: 10,
      checkedAt: "2026-01-01",
      loops: [base],
    }
    const load = vi.fn().mockRejectedValue(new Error("offline"))
    const read = networkReader(load)
    read.remember(cached)
    expect(await read("Base")).toEqual(cached)
    expect(load).toHaveBeenCalledWith("Base", cached)
  })
  it("coalesces cold requests, reuses each network and retains verified data during outages", async () => {
    vi.useFakeTimers()
    const first: ChainSnapshot = {
      network: "Base",
      chainId: 8453,
      blockNumber: 10,
      checkedAt: new Date().toISOString(),
      loops: [base],
    }
    const load = vi
      .fn()
      .mockResolvedValueOnce(first)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({
        ...first,
        network: "Gnosis",
        chainId: 100,
        loops: [gnosis],
      })
    const read = networkReader(load)
    await Promise.all([read("Base"), read("Base")])
    await read("Base")
    expect(load).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(COMMUNITY_CACHE_SECONDS * 1000)
    expect(await read("Base")).toEqual(first)
    expect((await read("Gnosis")).network).toBe("Gnosis")
    await read("Base")
    expect(load).toHaveBeenCalledTimes(3)
  })
  it("rejects a regressing index and adopts the next verified block", async () => {
    vi.useFakeTimers()
    const blocks = [10, 9, 12]
    const read = networkReader((network) =>
      Promise.resolve({
        network,
        chainId: 8453,
        blockNumber: blocks.shift()!,
        checkedAt: new Date().toISOString(),
        loops: [base],
      })
    )
    expect((await read("Base")).blockNumber).toBe(10)
    vi.advanceTimersByTime(COMMUNITY_CACHE_SECONDS * 1000)
    expect((await read("Base")).blockNumber).toBe(10)
    vi.advanceTimersByTime(COMMUNITY_CACHE_SECONDS * 1000)
    expect((await read("Base")).blockNumber).toBe(12)
  })
  it("reports cold failures without a zero snapshot, then retries after the backoff", async () => {
    vi.useFakeTimers()
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({
        network: "Base",
        blockNumber: 12,
        checkedAt: new Date().toISOString(),
      })
    const read = networkReader(load)
    await expect(read("Base")).rejects.toThrow("unavailable")
    await expect(read("Base")).rejects.toThrow("unavailable")
    expect(load).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(COMMUNITY_CACHE_SECONDS * 1000)
    expect((await read("Base")).blockNumber).toBe(12)
  })
})

it("deduplicates active wallets and adds claims across networks at each threshold", () => {
  const now = Date.parse("2026-12-22T12:00:00Z")
  const cutoff = now / 1000 - 30 * 86400
  const stats = walletRetention(
    [
      {
        ...gnosis,
        claims: {
          a: { count: 9, payout: "0" },
          b: { count: 30, payout: "0" },
          c: { count: 98, payout: "0" },
          d: { count: 9, payout: "0" },
        },
        lastActivityByWallet: {
          a: cutoff,
          b: cutoff - 1,
          c: cutoff - 1,
          d: cutoff - 1,
          registeredOnly: cutoff,
        },
      },
      {
        ...base,
        claims: { A: { count: 1, payout: "0" }, C: { count: 2, payout: "0" } },
        lastActivityByWallet: { A: cutoff + 1, C: cutoff - 1 },
      },
    ],
    now
  )
  expect(stats).toEqual({
    networks: ["Gnosis", "Base"],
    active30Days: 2,
    thresholds: [
      { minimum: 10, wallets: 3 },
      { minimum: 30, wallets: 2 },
      { minimum: 100, wallets: 1 },
    ],
  })
  expect(walletRetention([{ ...base, claims: null }])).toBeNull()
})
