"use client"

import { useRef, useState } from "react"
import { LuCheck } from "react-icons/lu"

import {
  participatingPeriods,
  seasonDayCount,
} from "@/lib/participation/season-games"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"

import { useSeason } from "./season-context"

export function SeasonDayPills({
  title,
  ticket = false,
  isFullSeason = false,
  onOpen,
}: {
  title: string
  ticket?: boolean
  isFullSeason?: boolean
  onOpen?: (trigger: HTMLButtonElement) => void
}) {
  const { state } = useSeason()
  const dayCount = seasonDayCount
  const currentDay = state.period
  const awaitingEntry = ticket && !state.registered
  const countedDays = awaitingEntry ? [] : participatingPeriods(state)
  const closedDays =
    state.phase === "review" || state.phase === "prizes"
      ? seasonDayCount
      : Math.max(0, state.period - 1)
  const missedDays = isFullSeason
    ? Array.from({ length: closedDays }, (_, i) => i + 1).filter(
        (day) => !countedDays.includes(day)
      )
    : []
  const [activeDay, setActiveDay] = useState(
    Math.max(1, Math.min(currentDay, dayCount))
  )
  const [tooltipDay, setTooltipDay] = useState<number | null>(null)
  const dayButtons = useRef<(HTMLButtonElement | null)[]>([])

  return (
    <TooltipProvider delayDuration={ticket ? 0 : 150}>
      <div
        className={ticket ? "s-ticket-days" : "s-game-day-pills"}
        style={
          ticket
            ? undefined
            : {
                gridTemplateColumns: `repeat(${dayCount}, minmax(0, 1fr))`,
                maxWidth: dayCount * 18 - 4,
              }
        }
        role="group"
        aria-label={`${title}: ${countedDays.length} Season days counted. Use arrow keys to explore dates.`}
      >
        {Array.from({ length: dayCount }, (_, index) => {
          const day = index + 1
          const filled = countedDays.includes(day)
          const missed = missedDays.includes(day)
          const date = `Jan. ${day}`
          const status =
            awaitingEntry && day <= currentDay
              ? "Not registered"
              : filled
              ? "Claimed"
              : missed
              ? "Missed day"
              : day <= closedDays
              ? "No claim"
              : day === currentDay
              ? "Not claimed yet"
              : "Upcoming"
          return (
            <Tooltip
              key={day}
              open={tooltipDay === day}
              onOpenChange={(open) =>
                setTooltipDay((current) =>
                  open ? day : current === day ? null : current
                )
              }
            >
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className={filled ? "is-filled" : missed ? "is-missed" : ""}
                  aria-label={`${date} · ${status}`}
                  aria-haspopup={onOpen ? "dialog" : undefined}
                  tabIndex={activeDay === day ? 0 : -1}
                  ref={(button) => {
                    dayButtons.current[index] = button
                  }}
                  onFocus={() => setActiveDay(day)}
                  onClick={(event) =>
                    onOpen ? onOpen(event.currentTarget) : setTooltipDay(day)
                  }
                  onKeyDown={(event) => {
                    if (event.altKey || event.ctrlKey || event.metaKey) return
                    const nextDay =
                      event.key === "ArrowRight" || event.key === "ArrowDown"
                        ? Math.min(dayCount, day + 1)
                        : event.key === "ArrowLeft" || event.key === "ArrowUp"
                        ? Math.max(1, day - 1)
                        : event.key === "Home"
                        ? 1
                        : event.key === "End"
                        ? dayCount
                        : null
                    if (nextDay == null) return
                    event.preventDefault()
                    dayButtons.current[nextDay - 1]?.focus()
                  }}
                />
              </TooltipTrigger>
              <TooltipContent
                side={ticket ? "right" : "top"}
                sideOffset={8}
                className="s-game-day-tooltip"
              >
                <strong>{date}</strong>
                {filled && <LuCheck aria-hidden="true" />}
                <span className={ticket ? undefined : "sr-only"}>{status}</span>
              </TooltipContent>
            </Tooltip>
          )
        })}
      </div>
    </TooltipProvider>
  )
}
