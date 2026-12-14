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
vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams(),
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
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("uses the shared Season heading and keeps the Season Games tab", () => {
    const html = renderToStaticMarkup(<GamesPage />)
    expect(html).toContain("<h1>Gyralis Claiming Season</h1>")
    expect(html).toContain(">Season Games</button>")
  })

  it.each([
    ["announced", true],
    ["registration", true],
    ["late", false],
    ["live", false],
    ["review", true],
    ["prizes", true],
  ] as const)("keeps every modal trigger enabled during %s", (stage, muted) => {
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
  })

  it("keeps the inactive styling off the modal content", () => {
    for (const game of seasonGames) {
      const html = renderToStaticMarkup(<SeasonGameDetails game={game} />)
      expect(html).toContain("How to")
      expect(html).not.toContain("data-season-inactive")
    }
  })
})
