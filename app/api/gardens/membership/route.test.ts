import { afterEach, expect, it, vi } from "vitest"

import { POST } from "./route"

vi.mock("@/env.mjs", () => ({
  env: {
    GARDENS_1HIVE_SUBGRAPH_ENDPOINT: "https://first.test",
    GARDENS_MARKEE_SUBGRAPH_ENDPOINT: "https://second.test",
    GARDENS_SUBGRAPH_ENDPOINTS: "https://first.test, https://third.test",
  },
}))

const userAddress = "0x" + "a".repeat(40)
const communityAddress = "0x" + "b".repeat(40)
function check(address = communityAddress) {
  return POST(
    new Request("https://example.test/api/gardens/membership", {
      method: "POST",
      body: JSON.stringify({ userAddress, communityAddress: address }),
    })
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

it("checks the supplied community across distinct configured indexes without issuing a registration", async () => {
  const fetch = vi.fn((url: string, _options: RequestInit) => {
    return Promise.resolve(
      Response.json({
        data: {
          memberCommunities:
            url === "https://third.test"
              ? [{ memberAddress: userAddress }]
              : [],
        },
      })
    )
  })
  vi.stubGlobal("fetch", fetch)
  expect(await (await check()).json()).toEqual({ member: true })
  expect(fetch).toHaveBeenCalledTimes(3)
  for (const [, options] of fetch.mock.calls) {
    expect(JSON.parse(String(options.body)).variables).toEqual({
      userAddress,
      communityAddress,
    })
  }
})

it("rejects malformed or zero community addresses before querying Gardens", async () => {
  const fetch = vi.fn()
  vi.stubGlobal("fetch", fetch)
  expect((await check("0x123")).status).toBe(400)
  expect((await check("0x" + "0".repeat(40))).status).toBe(400)
  expect(fetch).not.toHaveBeenCalled()
})

it("distinguishes a missing membership from an incomplete lookup", async () => {
  const fetch = vi.fn(() =>
    Promise.resolve(Response.json({ data: { memberCommunities: [] } }))
  )
  vi.stubGlobal("fetch", fetch)
  expect(await (await check()).json()).toEqual({ member: false })
  fetch.mockRejectedValueOnce(new Error("Network unavailable"))
  expect((await check()).status).toBe(503)
})
