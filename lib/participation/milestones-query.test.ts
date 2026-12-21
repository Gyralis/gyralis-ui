import { focusManager, QueryClient, QueryObserver } from "@tanstack/react-query"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { MilestoneData } from "./milestones"
import { milestonesQuery } from "./milestones-query"

// Enable QueryObserver's client-side timers without launching a browser.
vi.hoisted(() => vi.stubGlobal("window", {}))

const start = Date.parse("2026-12-19T00:00:00Z")
const data = (age = 0): MilestoneData => ({
  checkedAt: new Date(Date.now() - age).toISOString(),
  networks: ["Gnosis"],
  unavailable: ["Base"],
  cached: [],
  loopers: 241,
  claimers: 183,
  claims: 18957,
  registrations: 21325,
  hny: 418.384,
  personal: null,
})

describe("Milestones request lifecycle", () => {
  const fetcher = vi.fn<() => Promise<Response>>()
  let client: QueryClient
  function visit() {
    const observer = new QueryObserver(client, milestonesQuery)
    const leave = observer.subscribe(() => {})
    return { observer, leave }
  }

  beforeEach(() => {
    vi.stubGlobal("window", {})
    vi.useFakeTimers()
    vi.setSystemTime(start)
    client = new QueryClient()
    client.mount()
    fetcher
      .mockReset()
      .mockImplementation(() => Promise.resolve(Response.json(data())))
    vi.stubGlobal("fetch", fetcher)
  })
  afterEach(() => {
    client.unmount()
    client.clear()
    focusManager.setFocused(undefined)
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it("reuses a partially aged snapshot across navigation and focus until server expiry", async () => {
    fetcher.mockResolvedValueOnce(Response.json(data(120_000)))
    const first = visit()
    await vi.advanceTimersByTimeAsync(1)
    first.leave()
    await vi.advanceTimersByTimeAsync(60_000)
    const second = visit()
    focusManager.setFocused(false)
    focusManager.setFocused(true)
    await vi.advanceTimersByTimeAsync(119_998)
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(second.observer.getCurrentResult().data?.loopers).toBe(241)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetcher).toHaveBeenCalledTimes(2)
    second.leave()
  })

  it("joins an unfinished public request on quick return and runs one manual refresh", async () => {
    const first = visit()
    first.leave()
    const second = visit()
    await vi.advanceTimersByTimeAsync(1)
    expect(fetcher).toHaveBeenCalledTimes(1)
    await second.observer.refetch()
    expect(fetcher).toHaveBeenCalledTimes(2)
    second.leave()
  })

  it("keeps totals and coverage visible across an error, then accepts a successful retry", async () => {
    const { observer, leave } = visit()
    await vi.advanceTimersByTimeAsync(1)
    const prior = observer.getCurrentResult().data
    expect(prior?.claims).toBe(18957)
    fetcher
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
    const refresh = observer.refetch()
    await vi.advanceTimersByTimeAsync(1001)
    expect((await refresh).isRefetchError).toBe(true)
    expect(observer.getCurrentResult().data).toEqual(prior)
    fetcher.mockResolvedValueOnce(Response.json({ ...data(), loopers: 242 }))
    expect((await observer.refetch()).data?.loopers).toBe(242)
    leave()
  })

  it("avoids repeated requests while a stale server result revalidates", async () => {
    fetcher.mockResolvedValueOnce(Response.json(data(310_000)))
    const first = visit()
    await vi.advanceTimersByTimeAsync(1)
    first.leave()
    const second = visit()
    await vi.advanceTimersByTimeAsync(29_998)
    expect(fetcher).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetcher).toHaveBeenCalledTimes(2)
    second.leave()
  })

  it("checks an expired snapshot on return without discarding its totals", async () => {
    const first = visit()
    await vi.advanceTimersByTimeAsync(1)
    first.leave()
    await vi.advanceTimersByTimeAsync(301_000)
    const second = visit()
    expect(second.observer.getCurrentResult()).toMatchObject({
      isFetching: true,
      data: { loopers: 241 },
    })
    await vi.advanceTimersByTimeAsync(1)
    expect(fetcher).toHaveBeenCalledTimes(2)
    second.leave()
  })
})
