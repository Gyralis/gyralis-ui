import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { pollPeriodBoundary } from "./period-boundary"

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

it("retries a delayed chain until period 229 arrives", async () => {
  const periods = [228n, 228n, 229n]
  const check = vi.fn(() => Promise.resolve(periods.shift()! > 228n))
  const exhausted = vi.fn()
  pollPeriodBoundary(check, exhausted)
  await vi.runAllTimersAsync()
  expect(check).toHaveBeenCalledTimes(3)
  expect(exhausted).not.toHaveBeenCalled()
})
it("bounds failures and enables manual retry", async () => {
  const check = vi.fn().mockRejectedValue(new Error("Offline"))
  const exhausted = vi.fn()
  pollPeriodBoundary(check, exhausted)
  await vi.runAllTimersAsync()
  expect(check).toHaveBeenCalledTimes(6)
  expect(exhausted).toHaveBeenCalledTimes(1)
})
it("stops scheduled and in-flight retries on cleanup", async () => {
  const check = vi.fn(() => Promise.resolve(false))
  const exhausted = vi.fn()
  const stop = pollPeriodBoundary(check, exhausted)
  await vi.advanceTimersByTimeAsync(100)
  stop()
  pollPeriodBoundary(check, exhausted)()
  await vi.runAllTimersAsync()
  expect(check).toHaveBeenCalledTimes(2)
  expect(exhausted).not.toHaveBeenCalled()
})
