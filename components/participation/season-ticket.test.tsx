import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  createSeasonPreview,
  seasonPreviewReducer,
} from "@/lib/participation/season-preview"

import { SeasonHeader } from "./season-panels"

let state = createSeasonPreview()
vi.mock("./season-context", () => ({ useSeason: () => ({ state }) }))
vi.mock("wagmi", () => ({ useAccount: () => ({}) }))

function ticket() {
  return renderToStaticMarkup(<SeasonHeader pageHeader />)
}

describe("Season ticket", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React)
    state = createSeasonPreview()
  })
  afterEach(() => vi.unstubAllGlobals())

  it("shows the unnumbered ticket with one keyboard stop for all 30 dates", () => {
    const html = ticket()
    expect(html).toContain("<strong>01</strong>")
    expect(html).toContain("GYR - 01 BETA EDITION")
    expect(html).toContain("<strong>TBA</strong>")
    expect(html).toContain('<time dateTime="2027-01">January 2027</time>')
    expect(html).not.toContain(">Starts<")
    expect(html).not.toContain("s-ticket-serial")
    expect(html).not.toContain("is-filled")
    expect(html.match(/aria-label="Jan\. \d+ · Upcoming"/g)).toHaveLength(30)
    expect(html.match(/tabindex="0"/gi)).toHaveLength(1)
  })

  it("keeps the subtitle and announces registration beside the collapsed details", () => {
    const html = ticket()
    expect(html).toContain("One participation layer. Many ways to earn.")
    expect(html).toContain("Registration available soon")
    expect(html).toContain("<strong>$150</strong>")
    expect(html).not.toContain("Enter Season")
    const control = html.match(
      /aria-expanded="false" aria-controls="([^"]+)">Learn more/
    )
    if (!control) throw new Error("Missing Learn more button")
    expect(html).toContain(`id="${control[1]}" aria-hidden="true"`)
    expect(html.match(/class="s-info-ticket"/g)).toHaveLength(3)
    expect(
      html.match(/class="s-info-stub" aria-hidden="true"><svg/g)
    ).toHaveLength(3)
    expect(html).toContain("<dt>30 days of claiming</dt>")
    expect(html).toContain("You can claim from multiple Season Loops each day.")
    expect(html).toContain("<dt>Streaks &amp; Season Games</dt>")
    expect(html).toContain("<dt>Earn Season Points &amp; win prizes</dt>")
    expect(html).toContain("Top participants share the prize pool.")
    expect(html).not.toMatch(/\d+ Season Points?\b/)
  })

  it("numbers a confirmed entry and removes the number on withdrawal", () => {
    state = createSeasonPreview("registration")
    expect(ticket()).not.toContain("Registration available soon")
    expect(ticket()).toContain("Enter Season")
    expect(ticket()).not.toContain("s-ticket-serial")
    state = seasonPreviewReducer(state, {
      type: "registration",
      registered: true,
    })
    expect(ticket()).toContain("GYR-01-00042")
    expect(ticket()).toContain("Manage entry")
    expect(ticket()).not.toContain("is-filled")
    state = seasonPreviewReducer(state, {
      type: "registration",
      registered: false,
    })
    expect(ticket()).not.toContain("s-ticket-serial")
  })

  it("reveals eligible backdated participation only after late entry", () => {
    state = createSeasonPreview("late")
    expect(ticket()).not.toContain("is-filled")
    expect(ticket()).toContain("Jan. 1 · Not registered")
    state = seasonPreviewReducer(state, {
      type: "registration",
      registered: true,
    })
    expect(ticket()).toContain("Jan. 1 · Claimed")
    expect(ticket()).toContain("Jan. 2 · Not claimed yet")
  })

  it("marks one day per period across Loops and ignores Weekend Ritual and future dates", () => {
    state = createSeasonPreview("live")
    state.participationPeriods = [1, 1, 3, 15]
    const first = ticket()
    expect(first.match(/is-filled/g)).toHaveLength(2)
    expect(first).toContain("Jan. 2 · No claim")
    expect(first).toContain("Jan. 10 · No claim")
    expect(first).toContain("Jan. 15 · Upcoming")
    state = seasonPreviewReducer(state, { type: "claim", id: 4 })
    state = seasonPreviewReducer(state, { type: "claim", id: 3 })
    const html = ticket()
    expect(html.match(/is-filled/g)).toHaveLength(3)
    expect(html).toContain("Jan. 12 · Claimed")
    expect(html).toContain("GYR-01-00042")
  })

  it("keeps the final day and serial on the compact ticket after scoring closes", () => {
    state = createSeasonPreview("review")
    expect(ticket()).toContain("Jan. 30 · No claim")
    state = createSeasonPreview("prizes")
    const html = renderToStaticMarkup(<SeasonHeader compact />)
    expect(html).toContain("s-season-header is-compact")
    expect(html).toContain("<h2>Gyralis Claiming Season</h2>")
    expect(html).toContain("GYR-01-00042")
    expect(html).not.toContain(">Started<")
    expect(html.match(/is-filled/g)).toHaveLength(30)
    expect(html).toContain("Jan. 30 · Claimed")
  })

  it("advances the current day during the live phase without losing the previous claim", () => {
    state = createSeasonPreview("live")
    state = seasonPreviewReducer(state, { type: "claim", id: 4 })
    state = seasonPreviewReducer(state, {
      type: "clock",
      now: Date.parse("2027-01-13T00:00:00Z"),
    })
    expect(ticket()).toContain("Jan. 12 · Claimed")
    expect(ticket()).toContain("Jan. 13 · Not claimed yet")
    state = seasonPreviewReducer(state, { type: "claim", id: 4 })
    expect(ticket()).toContain("Jan. 13 · Claimed")
  })
})
