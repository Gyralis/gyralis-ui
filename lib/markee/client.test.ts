import { MarkeeClient } from "@markee_team/sdk"
import { zeroAddress } from "viem"
import { afterEach, describe, expect, it, vi } from "vitest"

import { markeeFetch, placement } from "./client"

afterEach(() => vi.unstubAllGlobals())

describe("Gyralis Markee", () => {
  it("loads the official board and suppresses messages without current moderation", async () => {
    const client = new MarkeeClient({ fetch: markeeFetch })
    const entry = {
      message: "Hello",
      views: 1,
      moderated: false,
      moderation: { state: "visible" },
    }
    const snapshot = {
      board: placement.address.toLowerCase(),
      chainId: 8453,
      strategy: "rent",
      autoModerationEnabled: true,
      entries: [entry],
    }
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(Response.json(snapshot)))
    )
    expect((await client.snapshot(placement)).entries[0].message).toBe("Hello")
    snapshot.autoModerationEnabled = false
    expect((await client.snapshot(placement)).entries[0].message).toBe("")
    snapshot.board = zeroAddress
    await expect(client.snapshot(placement)).rejects.toThrow("verify")
  })

  it.each(["prepare", "verify"])(
    "passes SDK %s requests and responses through unchanged",
    async (endpoint) => {
      const url = `https://www.markee.xyz/api/sdk/v1/${endpoint}?client=test`
      const init = { method: "POST", body: JSON.stringify({ placement }) }
      const response = Response.json({ id: "sdk-action" })
      const transport = vi.fn().mockResolvedValue(response)
      vi.stubGlobal("fetch", transport)

      expect(await markeeFetch(url, init)).toBe(response)
      expect(transport).toHaveBeenCalledWith(url, init)
      expect(response.bodyUsed).toBe(false)
    }
  )
})
