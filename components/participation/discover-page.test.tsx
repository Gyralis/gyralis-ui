import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { LoopRequirementsContext } from "@/lib/hooks/loops/use-loop-requirements"
import { activeDirectoryLoops } from "@/lib/loops/loop-requirements"
import { createSeasonPreview } from "@/lib/participation/season-preview"

import { DiscoverPage } from "./discover-page"
import { LoopDirectory, LoopOpportunityCard } from "./loop-directory"
import { LoopPractice } from "./loop-practice"

let search: string
let resolvedTheme: "light" | "dark"
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme }) }))
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock("./participation-shell", () => ({
  useParticipationSearch: () => search,
  useClearParticipationSearch: () => vi.fn(),
}))
vi.mock("./season-context", () => ({
  useSeason: () => ({ state: createSeasonPreview() }),
}))
vi.mock("./loop-claim-panel", () => ({ LoopClaimPanel: () => null }))
vi.mock("./loop-streaks", () => ({
  LoopStreaks: () => null,
  seasonStreaksTitle: "Season claiming streaks",
}))
vi.mock("wagmi", () => ({ useAccount: () => ({}) }))

describe("Loop cards in Explore and Loops", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React)
    search = ""
    resolvedTheme = "dark"
  })
  afterEach(() => vi.unstubAllGlobals())

  it.each(["light", "dark"] as const)(
    "uses only the %s artwork for the ticket and Loop covers",
    (theme) => {
      resolvedTheme = theme
      const light = theme === "light"
      const explore = renderToStaticMarkup(<DiscoverPage />)
      const directory = renderToStaticMarkup(<LoopDirectory />)
      for (const page of [explore, directory]) {
        for (const name of [
          "season-stub",
          "season-ribbon",
          "gardens",
          "merits",
        ]) {
          expect(page.includes(name + "-light.png")).toBe(light)
          expect(page.includes(name + ".png")).toBe(!light)
        }
        expect(page).toContain("rwagmi-cover.png")
        expect(page.includes("studio-light.png")).toBe(light)
      }
      const practice = renderToStaticMarkup(<LoopPractice />)
      expect(practice).toContain("img_2.png")
      expect(practice.includes("studio-light.png")).toBe(light)
    }
  )

  it("keeps the requirements action and puts the compact ticket above Loop tabs", () => {
    const html = renderToStaticMarkup(
      <LoopRequirementsContext.Provider value={vi.fn()}>
        <LoopDirectory />
      </LoopRequirementsContext.Provider>
    )
    expect(html).toContain("<h1>Loops</h1>")
    expect(html).toContain("<p>Your daily routine starts here.</p>")
    expect(html).toContain("Loop requirements")
    expect(html).toContain("s-season-header is-compact")
    expect(html).toContain("<h2>Gyralis Claiming Season</h2>")
    expect(html.indexOf("s-ticket-days")).toBeGreaterThan(
      html.indexOf("Loop requirements")
    )
    expect(html.indexOf('aria-label="Loop sections"')).toBeGreaterThan(
      html.indexOf("s-ticket-days")
    )
  })

  it("labels the entry guide on compact, full-size and practice cards", () => {
    for (const loop of [
      ...activeDirectoryLoops(),
      ...activeDirectoryLoops(1868),
    ]) {
      for (const compact of [true, false]) {
        const html = renderToStaticMarkup(
          <LoopRequirementsContext.Provider value={vi.fn()}>
            <LoopOpportunityCard
              loop={loop}
              compact={compact}
              large={!compact}
            />
          </LoopRequirementsContext.Provider>
        )
        expect(html).toContain(`aria-label="How to enter ${loop.title}"`)
        expect(html).toContain('title="How to enter this Loop"')
      }
    }
    expect(renderToStaticMarkup(<LoopPractice />)).toContain(
      'aria-label="How to enter Gyralis Loop"'
    )
  })

  it("shows the five For You sections in order, with upcoming Loops separate", () => {
    const html = renderToStaticMarkup(<DiscoverPage />)
    expect(html).toContain("<h2>Gyralis Claiming Season</h2>")
    expect(html).toContain("s-season-header is-compact")
    expect(html.match(/class="s-info-ticket"/g)).toHaveLength(3)
    expect(html).toContain(">How it works</button>")
    expect(html).toContain('Upcoming<span class="p-tab-count">1</span>')
    expect(html).not.toContain("Superfluid")
    const sections = [
      "<h1>Explore</h1>",
      "<p>Explore Loops, games and the Gyralis ecosystem.</p>",
      "s-season-header",
      "s-ticket-days",
      'aria-label="Discover categories"',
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
    const html = renderToStaticMarkup(
      <LoopRequirementsContext.Provider value={vi.fn()}>
        <DiscoverPage />
      </LoopRequirementsContext.Provider>
    )
    expect(html).toContain("<h2>Upcoming Loops</h2>")
    expect(html).toContain("<h3>All Gardens Communities</h3>")
    expect(html).toContain('href="/games?game=race"')
    expect(html).toContain('aria-label="Racing Loop: All Gardens Communities"')
    expect(html).toContain("<dt>Rewards</dt><dd>TBA</dd>")
    expect(html).toContain('<time dateTime="2027-01">Jan ’27</time>')
    expect(html).toContain('class="p-loop-alert-controls"')
    expect(html).toMatch(
      /aria-label="How to enter All Gardens Communities".*aria-haspopup="dialog".*aria-label="Notify me about All Gardens Communities".*aria-pressed="false"/
    )
    expect(html).not.toContain("Notification settings for")
    expect(html).not.toContain("/loops#loop-card-")
    expect(html).not.toContain("Nothing in this orbit")
  })
})
