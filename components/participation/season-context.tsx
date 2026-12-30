"use client"

import {
  createContext,
  useContext,
  useEffect,
  useReducer,
  useState,
  type ReactNode,
} from "react"
import dynamic from "next/dynamic"

import { localSeasonEnabled, seasonPreviewEnabled } from "@/config/local-season"
import {
  createSeasonPreview,
  previewScore,
  previewStandings,
  seasonDayWindow,
  seasonPhases,
  seasonPreviewReducer,
  seasonStart,
  seasonWindow,
} from "@/lib/participation/season-preview"

type Operation = "register" | "refund" | "prize"
function useSeasonModel() {
  const [state, dispatch] = useReducer(seasonPreviewReducer, undefined, () =>
    createSeasonPreview()
  )
  const [pending, setPending] = useState<Operation | null>(null)
  const [failNext, setFailNext] = useState(false)
  // Preview dates must never open registration for visitors. Only an explicit
  // scenario selection starts the simulated clock.
  const [clockOffset, setClockOffset] = useState<number | null>(null)
  useEffect(() => {
    if (clockOffset === null || state.phase === "prizes") return
    let timer: number
    const syncPhase = () => {
      window.clearTimeout(timer)
      const now = Date.now() + clockOffset
      const { phase, until } = seasonWindow(now)
      const { period, nextDay } = seasonDayWindow(now)
      if (phase !== state.phase || period !== state.period) {
        dispatch({ type: "clock", now })
      } else if (until !== null) {
        const next = Math.min(until, nextDay)
        timer = window.setTimeout(syncPhase, Math.min(next - now, 86400000))
      }
    }
    syncPhase()
    window.addEventListener("focus", syncPhase)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener("focus", syncPhase)
    }
  }, [state.phase, state.period, clockOffset])
  useEffect(() => {
    if (!pending) return
    const timer = window.setTimeout(() => {
      if (failNext) {
        dispatch({
          type: "message",
          message:
            "Preview action failed. Nothing changed. You can safely retry.",
        })
        setFailNext(false)
      } else if (pending === "prize") dispatch({ type: "prize" })
      else
        dispatch({ type: "registration", registered: pending === "register" })
      setPending(null)
    }, 700)
    return () => window.clearTimeout(timer)
  }, [pending, failNext])
  const standings = previewStandings(state)
  return {
    state,
    dispatch,
    score: previewScore(state),
    standings,
    rank: standings.find((p) => p.current)?.rank,
    entries:
      state.phase === "announced"
        ? 0
        : state.phase === "registration"
        ? 196 + Number(state.registered)
        : state.phase === "late"
        ? standings.length
        : 227,
    pending,
    countdownEndsAt: Date.parse(seasonStart) - (clockOffset ?? 0),
    transact: setPending,
    failNext,
    setFailNext,
    reset: (phase: typeof state.phase) => {
      setPending(null)
      setFailNext(false)
      setClockOffset(Date.parse(seasonPhases[phase].date) - Date.now())
      dispatch({ type: "scenario", phase })
    },
  }
}
const SeasonContext = createContext<ReturnType<typeof useSeasonModel> | null>(
  null
)
const ContractProvider = localSeasonEnabled
  ? dynamic(() =>
      import("./local-season-provider").then((mod) => mod.LocalSeasonProvider)
    )
  : null

export function SeasonProvider({ children }: { children: ReactNode }) {
  if (ContractProvider) return <ContractProvider>{children}</ContractProvider>
  if (!seasonPreviewEnabled) return <>{children}</>
  return <PreviewProvider>{children}</PreviewProvider>
}
function PreviewProvider({ children }: { children: ReactNode }) {
  const model = useSeasonModel()
  return (
    <SeasonContext.Provider value={model}>{children}</SeasonContext.Provider>
  )
}
export function useOptionalSeasonPreview() {
  return useContext(SeasonContext)
}
export function useSeason() {
  const context = useOptionalSeasonPreview()
  if (!context) throw new Error("useSeason requires SeasonProvider")
  return context
}
