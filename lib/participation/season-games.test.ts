import { describe, expect, it } from "vitest"

import { completionBonuses, seasonGames, weekendTimeline } from "./season-games"
import {
  createSeasonPreview,
  previewScore,
  previewStandings,
  seasonDayWindow,
  seasonPhases,
  seasonPreviewReducer,
  seasonPrizePool,
  seasonWindow,
} from "./season-preview"

describe("Season prize pool", () => {
  it.each([
    [0, 150],
    [100, 150],
    [149, 150],
    [150, 150],
    [151, 151],
    [227, 227],
  ])("sets the pool for %i entries to $%i", (entries, pool) => {
    expect(seasonPrizePool(entries)).toBe(pool)
  })
})

describe("Season preview stages", () => {
  it("keeps the announced Season free of personal activity and standings", () => {
    const state = createSeasonPreview()
    expect(state.phase).toBe("announced")
    expect(state.registered).toBe(false)
    expect(previewScore(state).total).toBe(0)
    expect(previewStandings(state)).toEqual([])
    expect(
      weekendTimeline(state).stops.every((stop) => stop.status === "upcoming")
    ).toBe(true)
    expect(
      seasonPreviewReducer(state, { type: "registration", registered: true })
    ).toBe(state)
    expect(
      seasonPreviewReducer(state, { type: "viewer", registered: true })
    ).toBe(state)
  })

  it.each([
    ["2026-12-24T23:59:59Z", "announced"],
    ["2026-12-25T00:00:00Z", "registration"],
    ["2026-12-31T23:59:59Z", "registration"],
    ["2027-01-01T00:00:00Z", "late"],
    ["2027-01-04T00:00:00Z", "live"],
    ["2027-01-30T23:59:59Z", "live"],
    ["2027-01-31T00:00:00Z", "review"],
  ])("shows the correct Season phase at %s", (time, phase) => {
    expect(seasonWindow(Date.parse(time)).phase).toBe(phase)
  })

  it("closes after day 30 and counts only qualifying Season days", () => {
    expect(seasonDayWindow(Date.parse("2027-01-30T23:59:59Z"))).toEqual({
      period: 30,
      nextDay: Date.parse("2027-01-31T00:00:00Z"),
    })
    const player = createSeasonPreview("prizes")
    expect(completionBonuses(player).marathon).toBe(30)
    player.participationPeriods = [
      ...player.participationPeriods.slice(0, 29),
      31,
    ]
    expect(completionBonuses(player).marathon).toBe(0)
  })

  it("credits the Early Bird bonus once at kickoff and includes it in the standings", () => {
    const registration = createSeasonPreview("registration")
    const entered = seasonPreviewReducer(registration, {
      type: "registration",
      registered: true,
    })
    expect(entered.registered).toBe(true)
    expect(previewScore(entered).total).toBe(0)
    expect(seasonPreviewReducer(entered, { type: "claim", id: 4 })).toBe(
      entered
    )
    const kickoff = seasonPreviewReducer(entered, {
      type: "clock",
      now: Date.parse("2027-01-01T00:00:00Z"),
    })
    expect(kickoff).toMatchObject({
      phase: "late",
      period: 1,
      registered: true,
    })
    expect(previewScore(kickoff)).toEqual({
      claims: 0,
      streaks: 0,
      games: 0,
      earlyBirdPoints: 5,
      total: 5,
    })
    expect(previewStandings(kickoff).find((row) => row.current)).toMatchObject({
      earlyBirdPoints: 5,
      total: 5,
    })
    expect(
      seasonPreviewReducer(kickoff, { type: "registration", registered: false })
    ).toBe(kickoff)
    const claimed = seasonPreviewReducer(kickoff, { type: "claim", id: 4 })
    expect(previewScore(claimed).total).toBe(6)
    const live = seasonPreviewReducer(claimed, {
      type: "clock",
      now: Date.parse(seasonPhases.live.date),
    })
    expect(previewScore(live).total).toBe(6)
  })

  it("excludes withdrawn and late entries from the Early Bird bonus", () => {
    const entered = seasonPreviewReducer(createSeasonPreview("registration"), {
      type: "registration",
      registered: true,
    })
    const withdrawn = seasonPreviewReducer(entered, {
      type: "registration",
      registered: false,
    })
    const kickoff = seasonPreviewReducer(withdrawn, {
      type: "clock",
      now: Date.parse("2027-01-01T00:00:00Z"),
    })
    expect(previewScore(kickoff).total).toBe(0)
    const late = seasonPreviewReducer(kickoff, {
      type: "registration",
      registered: true,
    })
    expect(previewScore(late).earlyBirdPoints).toBe(0)
    const live = seasonPreviewReducer(late, {
      type: "clock",
      now: Date.parse(seasonPhases.live.date),
    })
    const visitor = seasonPreviewReducer(live, {
      type: "viewer",
      registered: false,
    })
    const restored = seasonPreviewReducer(visitor, {
      type: "viewer",
      registered: true,
    })
    expect(previewScore(restored).earlyBirdPoints).toBe(0)
  })

  it("keeps both prize outcomes available with the Early Bird bonus", () => {
    const outside = seasonPreviewReducer(createSeasonPreview("prizes"), {
      type: "placement",
      winning: false,
    })
    const standings = previewStandings(outside)
    const paidPlaces = Math.ceil(standings.length * 0.15)
    expect(previewScore(outside).earlyBirdPoints).toBe(5)
    expect(standings.find((row) => row.current)?.rank).toBeGreaterThan(
      paidPlaces
    )
    expect(seasonPreviewReducer(outside, { type: "prize" })).toBe(outside)

    const inside = seasonPreviewReducer(outside, {
      type: "placement",
      winning: true,
    })
    expect(previewScore(inside).earlyBirdPoints).toBe(5)
    expect(seasonPreviewReducer(inside, { type: "prize" }).prizeClaimed).toBe(
      true
    )
  })
})

function at(time: string) {
  const state = createSeasonPreview("live")
  return {
    ...state,
    weekendTime: time,
    weekends: state.weekends.map(({ id }) => ({
      id,
      registered: false,
      claimed: false,
    })),
  }
}

describe("Weekend Ritual timeline", () => {
  it("starts the visual preview with Jan 10 claimed and its reward credited once", () => {
    const state = createSeasonPreview("live")
    const timeline = weekendTimeline(state)
    expect(state.weekendTime).toBe("2027-01-10T12:00:00Z")
    expect(timeline.stops.map((stop) => stop.status)).toEqual([
      "missed",
      "claimed",
      "upcoming",
      "upcoming",
    ])
    expect(state.weekends[1].registered).toBe(true)
    expect(timeline.progress).toBeGreaterThan(timeline.stops[1].position)
    expect(timeline.progress).toBeLessThan(timeline.stops[2].position)
    expect(
      previewScore(state).games - previewScore(at(state.weekendTime)).games
    ).toBe(3)
    expect(seasonPreviewReducer(state, { type: "weekend-claim", id: 2 })).toBe(
      state
    )
  })

  it("has the four January Sunday claim dates in chronological order", () => {
    const timeline = weekendTimeline(at("2027-01-09T12:00:00Z"))
    expect(timeline.stops.map((stop) => stop.claimAt.slice(0, 10))).toEqual([
      "2027-01-03",
      "2027-01-10",
      "2027-01-17",
      "2027-01-24",
    ])
    expect(timeline.stops.map((stop) => stop.position)).toEqual(
      [...timeline.stops.map((stop) => stop.position)].sort((a, b) => a - b)
    )
  })

  it.each([
    ["2027-01-01T12:00:00Z", 0],
    ["2027-01-02T00:00:00Z", 0],
    ["2027-01-13T12:00:00Z", 50],
    ["2027-01-25T00:00:00Z", 100],
    ["2027-02-14T00:00:00Z", 100],
  ])("tracks elapsed time at %s without inventing claims", (time, progress) => {
    const timeline = weekendTimeline(at(time))
    expect(timeline.progress).toBe(progress)
    expect(timeline.stops.some((stop) => stop.status === "claimed")).toBe(false)
  })

  it("moves toward a weekend before its claim window opens", () => {
    const earlier = weekendTimeline(at("2027-01-07T00:00:00Z"))
    const later = weekendTimeline(at("2027-01-09T12:00:00Z"))
    expect(later.progress).toBeGreaterThan(earlier.progress)
    expect(later.progress).toBeLessThan(later.stops[1].position)
  })

  it.each([
    ["2027-01-08T23:59:59Z", "upcoming", false, false],
    ["2027-01-09T00:00:00Z", "registered", true, false],
    ["2027-01-10T00:00:00Z", "claim", true, false],
    ["2027-01-10T23:59:59Z", "claim", true, false],
    ["2027-01-11T00:00:00Z", "missed", false, true],
  ])(
    "respects registration and claim boundaries at %s",
    (time, status, current, closed) => {
      const state = at(time)
      state.weekends[1].registered = true
      const stop = weekendTimeline(state).stops[1]
      expect(stop.status).toBe(status)
      expect(stop.current).toBe(current)
      expect(stop.closed).toBe(closed)
    }
  )

  it("distinguishes registration, Season entry and a missed Saturday", () => {
    expect(weekendTimeline(at("2027-01-09T00:00:00Z")).stops[1].status).toBe(
      "registration"
    )
    const visitor = { ...at("2027-01-09T00:00:00Z"), registered: false }
    expect(weekendTimeline(visitor).stops[1].status).toBe("entry-required")
    expect(weekendTimeline(at("2027-01-10T00:00:00Z")).stops[1].status).toBe(
      "missed"
    )
    // Missing Saturday registration must not mark Sunday as already elapsed.
    expect(weekendTimeline(at("2027-01-10T00:00:00Z")).stops[1].closed).toBe(
      false
    )
  })

  it("checks only recorded claims and keeps calendar progress independent", () => {
    const state = at("2027-01-11T00:00:00Z")
    const before = weekendTimeline(state)
    state.weekends[1] = { id: 2, registered: true, claimed: true }
    const after = weekendTimeline(state)
    expect(after.progress).toBe(before.progress)
    expect(
      after.stops
        .filter((stop) => stop.status === "claimed")
        .map((stop) => stop.id)
    ).toEqual([2])
    expect(after.stops[1].label).toBe("Claimed · +3 extra Season points")
  })

  it("handles invalid time and missing records without a claim-ready promise", () => {
    const invalid = weekendTimeline(at("invalid"))
    expect(invalid.progress).toBe(0)
    expect(invalid.stops.every((stop) => stop.status === "unavailable")).toBe(
      true
    )
    const state = at("2027-01-10T00:00:00Z")
    state.weekends = []
    expect(weekendTimeline(state).stops[1].status).toBe("unavailable")
  })

  it("finishes the calendar in review without turning missed claims into successes", () => {
    const timeline = weekendTimeline(createSeasonPreview("review"))
    expect(timeline.progress).toBe(100)
    expect(timeline.stops.every((stop) => stop.status === "missed")).toBe(true)
  })
})

describe("Revised game rewards", () => {
  it("awards Rule of 3 exactly nine points only when every required Loop qualifies", () => {
    const state = createSeasonPreview("live")
    state.requiredLoopIds = [3, 4]
    state.loops = state.loops.map((loop) => ({
      ...loop,
      claims: loop.id === 3 ? 2 : 20,
    }))
    expect(completionBonuses(state).explorer).toBe(0)
    state.loops = state.loops.map((loop) => ({ ...loop, claims: 3 }))
    expect(completionBonuses(state).explorer).toBe(9)
    expect(completionBonuses({ ...state, registered: false }).explorer).toBe(0)
    expect(
      completionBonuses({ ...state, requiredLoopIds: null }).explorer
    ).toBe(0)
    expect(seasonGames.find((game) => game.id === "explorer")?.bonus).toBe(9)
  })

  it("keeps a Sunday claim at three extra points, credits it once and updates its timeline stop", () => {
    let state = at("2027-01-09T12:00:00Z")
    state = seasonPreviewReducer(state, { type: "weekend-register", id: 2 })
    state = { ...state, weekendTime: "2027-01-10T12:00:00Z" }
    const before = previewScore(state)
    const claimed = seasonPreviewReducer(state, {
      type: "weekend-claim",
      id: 2,
    })
    const after = previewScore(claimed)
    expect(after.games - before.games).toBe(3)
    expect(after.claims - before.claims).toBe(1)
    expect(after.total - before.total).toBe(4)
    expect(weekendTimeline(claimed).stops[1].status).toBe("claimed")
    expect(
      seasonPreviewReducer(claimed, { type: "weekend-claim", id: 2 })
    ).toBe(claimed)
    expect(seasonGames.find((game) => game.id === "weekend")?.bonus).toBe(3)
  })
})
