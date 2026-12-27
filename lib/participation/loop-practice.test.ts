import { describe, expect, it } from "vitest"

import {
  initialPractice,
  practicePool,
  practiceReducer,
  practiceReward,
  practiceStreakTarget,
  type PracticeAction,
} from "./loop-practice"

describe("Gyralis Loop practice", () => {
  const registered = practiceReducer(initialPractice, "register")
  const readyToClaim = practiceReducer(registered, "advance")
  const claimed = practiceReducer(readyToClaim, "claim")
  const nextClaim = practiceReducer(claimed, "advance")
  const missed = practiceReducer(nextClaim, "miss")

  it("requires registration and a period change before claiming a share", () => {
    expect(registered).toMatchObject({ phase: "registered", period: 1 })
    expect(readyToClaim).toMatchObject({ phase: "claimable", period: 2 })
    expect(practiceReward(readyToClaim.period)).toEqual({
      loopers: 20,
      share: "5",
    })
    expect(claimed).toMatchObject({
      phase: "claimed",
      period: 2,
      claims: 1,
      streak: 1,
    })
  })

  it("varies the share by period and keeps the same split on claim and Back", () => {
    const counts = new Set<number>()
    for (let period = 1; period <= 31; period++) {
      const { loopers, share } = practiceReward(period)
      counts.add(loopers)
      expect(Number(share)).toBeCloseTo(practicePool / loopers, 3)
      expect(loopers).not.toBe(practiceReward(period + 1).loopers)
    }
    expect(Math.min(...counts)).toBe(10)
    expect(Math.max(...counts)).toBe(30)
    expect(practiceReward(claimed.period)).toEqual(
      practiceReward(readyToClaim.period)
    )
    expect(practiceReward(nextClaim.period)).toEqual({
      loopers: 25,
      share: "4",
    })
    expect(practiceReward(practiceReducer(nextClaim, "back").period)).toEqual(
      practiceReward(claimed.period)
    )
  })

  it("fills the first three claims before moving to the next streak milestone", () => {
    const second = practiceReducer(nextClaim, "claim")
    const third = practiceReducer(practiceReducer(second, "advance"), "claim")
    const fourth = practiceReducer(practiceReducer(third, "advance"), "claim")
    expect(
      [claimed, second, third, fourth].map(({ streak }) =>
        practiceStreakTarget(streak)
      )
    ).toEqual([3, 3, 3, 7])
    expect(practiceStreakTarget(missed.streak)).toBe(3)
  })

  it("automatically registers a successful claimant for the next period", () => {
    expect(nextClaim).toMatchObject({ phase: "claimable", period: 3 })
    expect(practiceReducer(nextClaim, "claim")).toMatchObject({
      phase: "claimed",
      claims: 2,
      streak: 2,
    })
  })

  it("resets the streak after a miss and allows recovery in a later period", () => {
    expect(missed).toMatchObject({
      phase: "missed",
      period: 4,
      claims: 1,
      streak: 0,
    })
    const rejoined = practiceReducer(missed, "register")
    expect(practiceReducer(rejoined, "claim")).toBe(rejoined)
    const recovered = practiceReducer(rejoined, "advance")
    expect(practiceReducer(recovered, "claim")).toMatchObject({
      period: 5,
      claims: 2,
      streak: 1,
    })
  })

  it("restores the full history step by step and permits a different choice", () => {
    const restored = practiceReducer(missed, "back")
    expect(practiceReducer(restored, "claim").streak).toBe(2)
    let current = missed
    for (const previous of [
      nextClaim,
      claimed,
      readyToClaim,
      registered,
      initialPractice,
    ]) {
      current = practiceReducer(current, "back")
      expect(current).toBe(previous)
    }
    expect(practiceReducer(current, "back")).toBe(initialPractice)
  })

  it("clears all previous steps on restart", () => {
    for (const state of [registered, readyToClaim, claimed, missed]) {
      expect(practiceReducer(state, "restart")).toBe(initialPractice)
    }
  })

  it("ignores duplicate actions and invalid transitions", () => {
    const actions: PracticeAction[] = ["register", "advance", "claim", "miss"]
    for (const state of [
      initialPractice,
      registered,
      readyToClaim,
      claimed,
      missed,
    ]) {
      const allowed = {
        ready: ["register"],
        registered: ["advance"],
        claimable: ["claim", "miss"],
        claimed: ["advance"],
        missed: ["register"],
      }[state.phase]
      for (const action of actions.filter(
        (value) => !allowed.includes(value)
      )) {
        expect(practiceReducer(state, action)).toBe(state)
      }
    }
  })
})
