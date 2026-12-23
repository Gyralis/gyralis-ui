import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { createSeasonPreview } from "@/lib/participation/season-preview"

import { SeasonPoints } from "./season-points"

let state = createSeasonPreview()
let isConnected = false
vi.mock("./season-context", () => ({ useSeason: () => ({ state }) }))
vi.mock("wagmi", () => ({ useAccount: () => ({ isConnected }) }))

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

  it("switches to the entry action when registration opens", () => {
    state = createSeasonPreview("registration")
    const html = renderToStaticMarkup(<SeasonPoints compact />)
    expect(html).toContain("Registration is open")
    expect(html).toContain("Enter Season")
    expect(html).not.toContain("Explore Season Games")
  })
})
