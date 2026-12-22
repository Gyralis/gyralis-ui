import { LoopCardsData } from "@/data/loops-data"
import { upcomingGardensLoop } from "@/data/upcoming-loops"
import { expect, it, vi } from "vitest"

import { deliverLoopAlerts, setLoopReminder } from "./upcoming-loop-alerts"

function reminderStorage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value)
    },
    removeItem: (key: string) => {
      values.delete(key)
    },
  }
}

it("confirms immediately, reminds once in the release month and links to the live Loop once", () => {
  const storage = reminderStorage()
  const send = vi.fn()
  const now = new Date("2027-01-01")
  const loop = {
    ...LoopCardsData[0],
    id: 101,
    title: "All Gardens Communities",
  }
  deliverLoopAlerts(storage, now, send)
  expect(send).not.toHaveBeenCalled()
  const before = new Date("2026-12-22")
  setLoopReminder(storage, upcomingGardensLoop, true, before, send)
  expect(send).toHaveBeenCalledWith(
    expect.objectContaining({ title: "Alert saved" })
  )
  deliverLoopAlerts(storage, before, send)
  expect(send).toHaveBeenCalledTimes(1)
  deliverLoopAlerts(storage, now, send, [{ ...loop, enabled: false }])
  deliverLoopAlerts(storage, now, send)
  expect(send).toHaveBeenCalledTimes(2)
  expect(send.mock.calls[1][0].title).toBe(loop.title)
  deliverLoopAlerts(storage, now, send, [loop])
  deliverLoopAlerts(storage, now, send, [loop])
  expect(send).toHaveBeenCalledTimes(3)
  expect(send.mock.calls[2][0].link.href).toBe("/loops#loop-card-101")
  expect(storage.getItem("gyralis:loop-alert:" + loop.title)).toBeNull()
})

it("does not repeat the confirmation during launch month or send alerts after cancellation", () => {
  const storage = reminderStorage()
  const send = vi.fn()
  const today = new Date("2027-01-07")
  setLoopReminder(storage, upcomingGardensLoop, true, today, send)
  deliverLoopAlerts(storage, today, send)
  expect(send).toHaveBeenCalledTimes(1)
  setLoopReminder(storage, upcomingGardensLoop, false, today, send)
  expect(send.mock.calls[1][0].title).toBe("Alerts off")
  deliverLoopAlerts(storage, today, send, [
    { ...LoopCardsData[0], title: upcomingGardensLoop.title, enabled: true },
  ])
  expect(send).toHaveBeenCalledTimes(2)
})

it("keeps an existing subscription and announces a revised date only once", () => {
  const storage = reminderStorage()
  const send = vi.fn()
  const today = new Date("2026-12-22")
  storage.setItem("gyralis:loop-alert:" + upcomingGardensLoop.title, "2027-02")
  deliverLoopAlerts(storage, today, send)
  deliverLoopAlerts(storage, today, send)
  expect(send).toHaveBeenCalledTimes(1)
  expect(send.mock.calls[0][0].description).toContain("Release expected")
})
