import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { LoopStreaks } from "./loop-streaks"

const { account, query } = vi.hoisted(() => ({
  account: { address: undefined as string | undefined },
  query: vi.fn(),
}))

vi.mock("wagmi", () => ({ useAccount: () => account }))
vi.mock("@tanstack/react-query", () => ({ useQuery: query }))
vi.mock("@rainbow-me/rainbowkit", () => ({ useConnectModal: () => ({}) }))
vi.mock("./participation-shell", () => ({ useParticipationSearch: () => "" }))

describe("Season claiming streaks", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React)
    query.mockReturnValue({ isPending: true })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it.each([undefined, "0xABCDE"])(
    "skips the wallet query and shows one InfoNotice outside a Season (%s)",
    (address) => {
      account.address = address
      const html = renderToStaticMarkup(<LoopStreaks />)
      expect(query).not.toHaveBeenCalled()
      expect(html.match(/role="note"/g)).toHaveLength(1)
      expect(html).toContain("gyralis-info")
      expect(html).toContain("No active Season")
      expect(html).not.toMatch(/Loading Season|Connect wallet|Try again/)
    }
  )

  it("scopes live streaks to the configured Season and wallet", () => {
    account.address = "0xABCDE"
    renderToStaticMarkup(<LoopStreaks activeSeasonId="season-1" />)
    expect(query).toHaveBeenCalledWith(
      expect.objectContaining({
        enabled: true,
        queryKey: ["season-streaks", "season-1", "0xabcde"],
      })
    )
  })
})
