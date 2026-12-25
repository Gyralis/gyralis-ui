import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { seasonGames } from "@/lib/participation/season-games"
import {
  createSeasonPreview,
  type SeasonPhase,
} from "@/lib/participation/season-preview"

import { GamesPage } from "./games-page"
import { SeasonGameDetails } from "./season-game-card"

let phase: SeasonPhase
let selectedGame: string | undefined
vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
  useSearchParams: () =>
    new URLSearchParams(selectedGame ? { game: selectedGame } : {}),
}))
// Render the open dialog inline so its banner can be checked without a browser.
vi.mock("@radix-ui/react-dialog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@radix-ui/react-dialog")>()),
  Portal: ({ children }: React.PropsWithChildren) => children,
}))
vi.mock("./participation-shell", () => ({ useParticipationSearch: () => "" }))
vi.mock("./season-context", () => ({
  useSeason: () => ({ state: createSeasonPreview(phase) }),
}))
vi.mock("wagmi", () => ({ useAccount: () => ({}) }))

describe("Season Games cards", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React)
    phase = "announced"
    selectedGame = undefined
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("places the compact ticket between the Games introduction and tabs", () => {
    const html = renderToStaticMarkup(<GamesPage />)
    expect(html).toContain("<h1>Season Games</h1>")
    expect(html.match(/Take your claims further\./g)).toHaveLength(1)
    expect(html).toContain('class="s-season-header is-compact"')
    expect(html).toContain("<h2>Gyralis Claiming Season</h2>")
    expect(html.indexOf("s-season-header")).toBeGreaterThan(
      html.indexOf("Take your claims further.")
    )
    expect(html.indexOf('id="season-games"')).toBeGreaterThan(
      html.indexOf("s-season-header")
    )
    expect(html).toContain('aria-label="$150 guaranteed prize pool"')
    expect(html).toContain("<strong>$150</strong>")
    expect(html).toContain(">Season Games</button>")
    expect(html).toContain(">Guaranteed prize pool</small>")
    expect(html.match(/s-game-status/g)).toHaveLength(seasonGames.length)
    expect(html).toContain(">Loop list pending</span>")
  })

  it("shows the upcoming Gardens Loop on both the race card and dialog", () => {
    phase = "prizes"
    selectedGame = "race"
    const html = renderToStaticMarkup(<GamesPage />)
    expect(
      html.match(/aria-label="Racing Loop: All Gardens Communities"/g)
    ).toHaveLength(2)
    expect(html.match(/10 claims in <span/g)).toHaveLength(2)
    expect(html).toContain(
      "Be among the first 10 to make 10 claims in All Gardens Communities"
    )
    expect(html.match(/Gardens Race · 0 \/ 10 claims/g)).toHaveLength(2)
    expect(html).toContain(
      "10 different periods of the All Gardens Communities Loop"
    )
    expect(html).not.toContain("Racing Loop: 1Hive Gardens")
    expect(html).not.toContain("Target reached · results pending")
  })

  const stages = [
    ["announced", true],
    ["registration", true],
    ["late", false],
    ["live", false],
    ["review", true],
    ["prizes", true],
  ] as const

  it.each(stages)(
    "keeps every modal trigger enabled during %s",
    (stage, muted) => {
      phase = stage
      const html = renderToStaticMarkup(<GamesPage />)
      expect(html.match(/data-season-inactive="true"/g) ?? []).toHaveLength(
        muted ? seasonGames.length : 0
      )
      const triggers = html.match(/<button class="s-game-open"[^>]*>/g) ?? []
      expect(triggers).toHaveLength(seasonGames.length)
      for (const trigger of triggers) {
        expect(trigger).toContain('aria-haspopup="dialog"')
        expect(trigger).not.toContain("disabled")
      }
    }
  )

  it.each(stages)(
    "matches the modal artwork to scoring during %s",
    (stage, muted) => {
      phase = stage
      selectedGame = "sprint"
      const html = renderToStaticMarkup(<GamesPage />)
      const banner = html.match(/<div class="s-game-dialog-art"[^>]*>/)?.[0]
      expect(banner).toBeDefined()
      expect(banner?.includes("data-season-inactive")).toBe(muted)
    }
  )

  it("keeps the Weekend Ritual timeline and rules without the schedule below them", () => {
    phase = "live"
    const game = seasonGames.find((item) => item.id === "weekend")!
    const html = renderToStaticMarkup(<SeasonGameDetails game={game} />)
    expect(html).toContain("Season weekend claims")
    expect(html).toContain("How to")
    expect(html).not.toContain("s-weekend-participation")
    expect(html).not.toContain("Preview weekend states")
  })

  it("keeps the inactive styling off the modal content", () => {
    for (const game of seasonGames) {
      const html = renderToStaticMarkup(<SeasonGameDetails game={game} />)
      expect(html).toContain("How to")
      expect(html).not.toContain("data-season-inactive")
    }
  })
})
