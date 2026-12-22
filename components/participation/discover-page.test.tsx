import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { createSeasonPreview } from "@/lib/participation/season-preview"

import { DiscoverPage } from "./discover-page"

let search: string
vi.mock("./participation-shell", () => ({
  useParticipationSearch: () => search,
}))
vi.mock("./season-context", () => ({
  useSeason: () => ({ state: createSeasonPreview() }),
}))
vi.mock("./loop-claim-panel", () => ({ LoopClaimPanel: () => null }))
vi.mock("./loop-streaks", () => ({ LoopStreaks: () => null }))
vi.mock("wagmi", () => ({ useAccount: () => ({}) }))

describe("Upcoming Loops in Explore", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React)
    search = ""
  })
  afterEach(() => vi.unstubAllGlobals())

  it("shows the five For You sections in order, with upcoming Loops separate", () => {
    const html = renderToStaticMarkup(<DiscoverPage />)
    expect(html).toContain(">How it works</button>")
    expect(html).toContain('Upcoming<span class="p-tab-count">1</span>')
    const sections = [
      "s-season-header",
      "<h2>Active Loops</h2>",
      'href="/loops#loop-card-',
      "<h2>Upcoming Loops</h2>",
      "<h3>All Gardens Communities</h3>",
      "<h2>Season Games</h2>",
      "<h2>Explore ecosystems</h2>",
    ]
    let previous = -1
    for (const section of sections) {
      const position = html.indexOf(section)
      expect(position, section).toBeGreaterThan(previous)
      previous = position
    }
  })

  it("finds the Gardens announcement without offering a live claim", () => {
    search = "gardens communities"
    const html = renderToStaticMarkup(<DiscoverPage />)
    expect(html).toContain("<h2>Upcoming Loops</h2>")
    expect(html).toContain("<h3>All Gardens Communities</h3>")
    expect(html).toContain('href="/games?game=race"')
    expect(html).toContain('aria-label="Racing Loop: All Gardens Communities"')
    expect(html).toContain("<dt>Rewards</dt><dd>TBA</dd>")
    expect(html).toContain('<time dateTime="2027-01">Jan ’27</time>')
    expect(html).not.toContain("/loops#loop-card-")
    expect(html).not.toContain("Nothing in this orbit")
  })
})
