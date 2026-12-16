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

  it("uses the shared Season heading and keeps the Season Games tab", () => {
    const html = renderToStaticMarkup(<GamesPage />)
    expect(html).toContain("<h1>Gyralis Claiming Season</h1>")
    expect(html).toContain('aria-label="$100 guaranteed prize pool"')
    expect(html).toContain("<strong>$100</strong>")
    expect(html).toContain(">Season Games</button>")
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

  it("keeps the inactive styling off the modal content", () => {
    for (const game of seasonGames) {
      const html = renderToStaticMarkup(<SeasonGameDetails game={game} />)
      expect(html).toContain("How to")
      expect(html).not.toContain("data-season-inactive")
    }
  })
})
