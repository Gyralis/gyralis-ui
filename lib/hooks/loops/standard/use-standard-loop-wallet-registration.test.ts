import { QueryClient, QueryObserver } from "@tanstack/react-query"
import { numberToHex, padHex, toEventSelector } from "viem"
import { afterEach, describe, expect, it, vi } from "vitest"

import { confirmedRegistrationActivity } from "@/lib/activity/confirmed-registrations"
import {
  deriveStandardLoopClaimStatus,
  getStandardLoopTimerTitle,
} from "@/lib/loops/standard-loop-state"

import {
  cacheConfirmedRegistration,
  walletRegistrationQuery,
} from "./use-standard-loop-wallet-registration"

const scope = {
  address: "0x8995641fb3E452bC1359E79A738a6DE556015696",
  chainId: 100,
  user: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  currentPeriod: 228n,
} as const
const other = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
const sender = padHex(scope.user)
const period = numberToHex(229n, { size: 32 })
const register = toEventSelector("Register(address,uint256)")
const log = {
  address: scope.address.toLowerCase(),
  data: "0x",
  topics: [register, sender, period],
  logIndex: 1,
} as const
const receipt = { status: "success", logs: [log] } as const
const options = walletRegistrationQuery(scope)
const negative = () =>
  Response.json({
    success: true,
    result: { registered: false, indexedBlock: 100 },
  })

describe("confirmed next-period registration", () => {
  const client = new QueryClient()
  afterEach(() => {
    client.clear()
    vi.unstubAllGlobals()
  })

  it("replaces a cached negative and keeps the countdown after refresh and remount", async () => {
    const fetcher = vi.fn(negative)
    vi.stubGlobal("fetch", fetcher)
    const first = new QueryObserver(client, options)
    const leave = first.subscribe(() => {})
    expect((await first.refetch()).data).toBe(false)
    expect(fetcher).toHaveBeenCalledWith(
      expect.stringContaining("periodNumber=229"),
      expect.anything()
    )
    cacheConfirmedRegistration(client, scope, receipt)
    expect((await first.refetch()).data).toBe(true)
    leave()

    const second = new QueryObserver(client, walletRegistrationQuery(scope))
    const unsubscribe = second.subscribe(() => {})
    const result = second.getCurrentResult()
    const status = deriveStandardLoopClaimStatus({
      hasClaimed: false,
      hasError: result.isError,
      isClaimable: false,
      isEntered: result.data === true,
      isLoading: result.isLoading,
    })
    expect(getStandardLoopTimerTitle(status)).toBe("Claim available in")
    expect(result.isFetching).toBe(false)
    expect(fetcher).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it("cancels a delayed negative already in flight before confirmation", async () => {
    let resolve!: (response: Response) => void
    const pending = new Promise<Response>((done) => {
      resolve = done
    })
    const fetcher = vi.fn((_url: string, _init: RequestInit) => pending)
    vi.stubGlobal("fetch", fetcher)
    const observer = new QueryObserver(client, options)
    const refresh = observer.refetch()
    cacheConfirmedRegistration(client, scope, receipt)
    expect(fetcher.mock.calls[0][1].signal?.aborted).toBe(true)
    resolve(negative())
    await refresh
    expect(client.getQueryData(options.queryKey)).toBe(true)
  })

  it("isolates the receipt by wallet, chain, contract and target period", () => {
    cacheConfirmedRegistration(client, scope, receipt)
    for (const change of [
      { user: other },
      { chainId: 8453 },
      { address: other },
      { currentPeriod: 229n },
    ] as const) {
      const next = walletRegistrationQuery({ ...scope, ...change })
      expect(client.getQueryData(next.queryKey)).toBeUndefined()
    }
    expect(client.getQueryData(options.queryKey)).toBe(true)
  })

  it("ignores reverts, missing events and unrelated registrations", () => {
    client.setQueryData(options.queryKey, false)
    cacheConfirmedRegistration(client, scope, {
      ...receipt,
      status: "reverted",
    })
    cacheConfirmedRegistration(client, scope, { status: "success", logs: [] })
    cacheConfirmedRegistration(client, scope, {
      status: "success",
      logs: [
        { ...log, address: other },
        { ...log, topics: [register, padHex(other), period] },
        { ...log, topics: [register, sender, numberToHex(228n, { size: 32 })] },
        {
          ...log,
          topics: [toEventSelector("Claim(address,uint256)"), sender, period],
        },
        { ...log, topics: [register] },
      ],
    })
    expect(client.getQueryData(options.queryKey)).toBe(false)
  })

  it.each([
    log,
    { ...log, topics: [register, sender], data: period },
    {
      ...log,
      topics: [
        toEventSelector("Register(address,address,uint256)"),
        sender,
        padHex(other),
        period,
      ],
    },
  ])("recognizes the same Register layout as Latest Activity (%#)", (entry) => {
    const logs = [entry]
    expect(
      cacheConfirmedRegistration(client, scope, { status: "success", logs })
    ).toBe(true)
    const activity = confirmedRegistrationActivity({
      action: "claim",
      blockNumber: 102n,
      chainId: scope.chainId,
      transactionHash: numberToHex(1n, { size: 32 }),
      logs,
    })
    expect(activity).toMatchObject([
      { wallet: scope.user, item: { period: "229" } },
    ])
  })
})
