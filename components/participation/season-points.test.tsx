import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { createSeasonPreview } from "@/lib/participation/season-preview"

import { SeasonSummary } from "./right-side"
import { SeasonPoints } from "./season-points"

let state = createSeasonPreview()
let isConnected = false
vi.mock("./season-context", () => ({ useSeason: () => ({ state }) }))
vi.mock("wagmi", () => ({ useAccount: () => ({ isConnected }) }))
vi.mock("@/components/loops/loops-markee", () => ({ LoopsMarkee: () => null }))
vi.mock("./latest-activity", () => ({ LatestActivity: () => null }))

describe("Pre-season sidebar", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React)
    state = createSeasonPreview()
    isConnected = false
  })
  afterEach(() => vi.unstubAllGlobals())

  it.each([false, true])(
    "shows the announcement with wallet connected = %s",
    (connected) => {
      isConnected = connected
      const html = renderToStaticMarkup(<SeasonPoints compact />)
      expect(html).toContain(">Season 01<")
      expect(html).toContain(">Upcoming<")
      expect(html).toContain('<time dateTime="2027-01">January 2027</time>')
      expect(html).toContain("$150</strong> Guaranteed prize pool")
      expect(html).toContain('href="/games?view=bonus#season-games"')
      expect(html).toContain("Explore Season Games")
      expect(html).not.toContain("How to earn SP")
      expect(html).not.toContain("Enter Season")
    }
  )

  it("preserves the full-size earning guide", () => {
    const html = renderToStaticMarkup(<SeasonPoints />)
    expect(html).toContain("How to earn SP")
    expect(html).toContain("Explore Season Games")
  })

  it.each(["registration", "late"] as const)(
    "keeps both sidebar views upcoming during preview %s",
    (phase) => {
      state = createSeasonPreview(phase)
      for (const connected of [false, true]) {
        isConnected = connected
        const html = renderToStaticMarkup(<SeasonPoints compact />)
        expect(html).toContain(">Upcoming<")
        expect(html).toContain("January 2027")
        expect(html).toContain("$150</strong> Guaranteed prize pool")
        expect(html).toContain("Explore Season Games")
        expect(html).not.toMatch(
          /Registration is open|Enter Season|Manage entry/
        )
        const summary = renderToStaticMarkup(
          <SeasonSummary open={false} onToggle={vi.fn()} />
        )
        expect(summary).toContain("Upcoming Jan ’27")
        expect(summary).not.toMatch(/registration/i)
      }
    }
  )

  it("preserves the entry preview outside the sidebar", () => {
    state = createSeasonPreview("registration")
    const html = renderToStaticMarkup(<SeasonPoints />)
    expect(html).toContain("Registration is open")
    expect(html).toContain("Enter Season")
    expect(html).not.toContain("Explore Season Games")
  })
})
