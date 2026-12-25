"use client"

import { useEffect, useState } from "react"
import { LoopCardsData } from "@/data/loops-data"
import { upcomingGardensLoop } from "@/data/upcoming-loops"
import { LuBell, LuBellRing } from "react-icons/lu"

import { notify } from "@/lib/notifications"
import { formatShortMonth } from "@/lib/utils/time"

const prefix = "gyralis:loop-alert:"
export const upcomingLoops = [upcomingGardensLoop].filter(
  (upcoming) =>
    !LoopCardsData.some((loop) => loop.enabled && loop.title === upcoming.title)
)

// A release month is an estimate. Announce availability only when the
// corresponding Loop is enabled, even after its announcement is removed.
export function deliverLoopAlerts(
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">,
  today: Date,
  send: typeof notify,
  directory = LoopCardsData
) {
  for (const loop of directory) {
    const key = prefix + loop.title
    if (!loop.enabled || !storage.getItem(key)) continue
    send({
      type: "success",
      title: loop.title + " is live",
      link: { href: `/loops#loop-card-${loop.id}`, label: "View Loop" },
    })
    storage.removeItem(key)
  }
  for (const loop of upcomingLoops) {
    const key = prefix + loop.title
    const watch = storage.getItem(key)
    if (!watch) continue
    const due = today.toISOString().slice(0, 7) === loop.releaseMonth
    const state = due ? "due:" + loop.releaseMonth : loop.releaseMonth
    if (watch === state || (watch === "due:" + loop.releaseMonth && !due))
      continue
    send({
      type: "info",
      title: loop.title,
      description: due
        ? "Expected this month. We’ll let you know here when it goes live."
        : "Release expected " + formatShortMonth(loop.releaseMonth) + ".",
      link: {
        href: "/discover?q=" + encodeURIComponent(loop.title),
        label: "View announcement",
      },
    })
    storage.setItem(key, state)
  }
}

export function UpcomingLoopAlerts() {
  useEffect(() => {
    function check() {
      if (document.hidden) return
      try {
        deliverLoopAlerts(window.localStorage, new Date(), notify)
      } catch {
        /* Browsers with disabled storage cannot persist reminders. */
      }
    }
    check()
    window.addEventListener("focus", check)
    document.addEventListener("visibilitychange", check)
    return () => {
      window.removeEventListener("focus", check)
      document.removeEventListener("visibilitychange", check)
    }
  }, [])
  return null
}

type ReminderProps = { loop: (typeof upcomingLoops)[number] }

export function setLoopReminder(
  storage: Pick<Storage, "setItem" | "removeItem">,
  loop: ReminderProps["loop"],
  enabled: boolean,
  today: Date,
  send: typeof notify
) {
  const key = prefix + loop.title
  if (!enabled) {
    storage.removeItem(key)
    send({ type: "info", title: "Alerts off", description: loop.title })
    return
  }

  // If the release month has already started, the confirmation doubles as
  // this month's reminder. Refocusing the tab shouldn't repeat it.
  const upcoming = today.toISOString().slice(0, 7) < loop.releaseMonth
  storage.setItem(
    key,
    upcoming ? loop.releaseMonth : "due:" + loop.releaseMonth
  )
  send({
    type: "success",
    title: "Alert saved",
    description: upcoming
      ? `We’ll remind you here in ${formatShortMonth(
          loop.releaseMonth
        )} and when ${loop.title} goes live.`
      : `We’ll let you know here when ${loop.title} goes live.`,
    duration: 7000,
  })
}

export function LoopReminder({ loop }: ReminderProps) {
  const key = prefix + loop.title
  const [watching, setWatching] = useState(false)
  const [blocked, setBlocked] = useState(false)
  useEffect(() => {
    function sync() {
      try {
        setWatching(Boolean(localStorage.getItem(key)))
      } catch {
        setBlocked(true)
      }
    }
    sync()
    window.addEventListener("storage", sync)
    return () => window.removeEventListener("storage", sync)
  }, [key])
  function toggle() {
    try {
      setLoopReminder(localStorage, loop, !watching, new Date(), notify)
      setWatching(!watching)
    } catch {
      setBlocked(true)
      notify({
        type: "error",
        title: "Couldn’t save alert",
        description: "Enable browser storage to save alerts.",
      })
    }
  }
  const label = watching
    ? "Alerts on · Click to turn off"
    : "Notify me in this browser"
  return (
    <button
      type="button"
      className="p-mini-loop-help"
      aria-label={`Notify me about ${loop.title}`}
      title={blocked ? "Enable browser storage to save alerts" : label}
      aria-pressed={watching}
      disabled={blocked}
      onClick={toggle}
    >
      {watching ? <LuBellRing aria-hidden /> : <LuBell aria-hidden />}
    </button>
  )
}
