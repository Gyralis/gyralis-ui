import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { LatestActivity } from "./latest-activity"

const query = vi.hoisted(() => vi.fn())
vi.mock("@tanstack/react-query", () => ({ useQuery: query }))
vi.mock("next/navigation", () => ({ usePathname: () => "/loops" }))
vi.mock("wagmi", () => ({ useAccount: () => ({ address: "0xabc" }) }))
// Expose the portal's content for server-rendered copy and placement checks.
vi.mock("@/components/ui/tooltip", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/ui/tooltip")>()),
  TooltipContent: ({ children }: React.PropsWithChildren) => (
    <span role="tooltip">{children}</span>
  ),
}))

const receipt = {
  id: "registration",
  kind: "registration",
  source: "receipt",
  chainId: 8453,
  loopName: "RWAGMI",
  logoSrc: "/rwagmi-logo.png",
  timestamp: 1797422400,
  transactionUrl: "https://basescan.org/tx/0xabc",
}

describe("Latest Activity warnings", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    query.mockReset()
  })

  it("keeps the receipt visible and limits the chain warning to the tooltip", () => {
    query.mockReturnValue({
      data: { items: [receipt], unavailableChains: ["Base"] },
    })
    const html = renderToStaticMarkup(<LatestActivity />)
    expect(html).toContain("Registered")
    expect(html).toContain('role="tooltip">Activity on Base may be incomplete.')
    expect(html).not.toContain("p-activity-warning")
    expect(html.indexOf("p-activity-info")).toBeGreaterThan(
      html.indexOf("Latest Activity")
    )
    expect(html.indexOf("p-activity-info")).toBeLessThan(
      html.indexOf("Refresh latest activity")
    )
  })

  it("shows five recent actions with relative and full timestamps", () => {
    vi.useFakeTimers()
    vi.setSystemTime((receipt.timestamp + 120) * 1000)
    const items = Array.from({ length: 6 }, (_, i) => ({
      ...receipt,
      id: String(i),
      loopName: `Loop ${i}`,
    }))
    query.mockReturnValue({ data: { items, unavailableChains: [] } })
    const html = renderToStaticMarkup(<LatestActivity />)
    expect(html.match(/<time /g)).toHaveLength(5)
    expect(html).toContain("2 min ago")
    expect(html).toContain(new Date(receipt.timestamp * 1000).toLocaleString())
    expect(html).not.toContain("Loop 5")
    expect(html).toContain("Show 1 more")
  })

  it("omits the icon when history is available", () => {
    query.mockReturnValue({ data: { items: [receipt], unavailableChains: [] } })
    expect(renderToStaticMarkup(<LatestActivity />)).not.toContain(
      "p-activity-info"
    )
  })

  it("keeps initial load failures visible without a tooltip", () => {
    query.mockReturnValue({ isError: true })
    const html = renderToStaticMarkup(<LatestActivity />)
    expect(html).toContain("Couldn’t load activity. Try refreshing.")
    expect(html).not.toContain("p-activity-info")
  })
})
