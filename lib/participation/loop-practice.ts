import { scoringConfig } from "@/lib/scoring/config"
import {
  formatTokenAmount,
  TOKEN_AMOUNT_FORMATS,
} from "@/lib/utils/token-amount"

export const practicePool = 100

// A repeatable sequence keeps the same split when revisiting a period.
const registrations = [16, 20, 25, 10, 30, 12, 24, 18, 15, 28]

export function practiceReward(period: number) {
  const loopers = registrations[(period - 1) % registrations.length]
  const share = formatTokenAmount(String(practicePool / loopers), {
    ...TOKEN_AMOUNT_FORMATS.claim,
    minimumFractionDigits: 0,
  })
  return { loopers, share }
}

export function practiceStreakTarget(streak: number) {
  return scoringConfig.streakBonuses.find((bonus) => bonus.streak >= streak)
    ?.streak
}

export type PracticeAction =
  | "register"
  | "advance"
  | "claim"
  | "miss"
  | "back"
  | "restart"

export interface PracticeState {
  phase: "ready" | "registered" | "claimable" | "claimed" | "missed"
  period: number
  streak: number
  claims: number
  previous?: PracticeState
}

export const initialPractice: PracticeState = {
  phase: "ready",
  period: 1,
  streak: 0,
  claims: 0,
}

// Keep a snapshot per deliberate step. Neither hovering nor the brief
// confirmation animation should add an extra step to Back.
export function practiceReducer(
  state: PracticeState,
  action: PracticeAction
): PracticeState {
  switch (action) {
    case "register":
      if (state.phase !== "ready" && state.phase !== "missed") return state
      return { ...state, phase: "registered", previous: state }
    case "advance":
      if (state.phase !== "registered" && state.phase !== "claimed")
        return state
      return {
        ...state,
        phase: "claimable",
        period: state.period + 1,
        previous: state,
      }
    case "claim":
      if (state.phase !== "claimable") return state
      return {
        ...state,
        phase: "claimed",
        streak: state.streak + 1,
        claims: state.claims + 1,
        previous: state,
      }
    case "miss":
      if (state.phase !== "claimable") return state
      return {
        ...state,
        phase: "missed",
        period: state.period + 1,
        streak: 0,
        previous: state,
      }
    case "back":
      return state.previous ?? state
    case "restart":
      return initialPractice
  }
}
