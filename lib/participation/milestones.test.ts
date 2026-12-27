import { describe, expect, it } from "vitest"

import {
  milestoneFreshness,
  milestones,
  type MilestoneData,
} from "./milestones"

const snapshot: MilestoneData = {
  networks: ["Gnosis", "Base"],
  checkedAt: "2026-12-18",
  unavailable: [],
  cached: [],
  claims: 25000,
  registrations: 30000,
  loopers: 241,
  claimers: 183,
  hny: 499.999,
  personal: null,
}
describe("All-time milestones", () => {
  it("uses unique registered wallets for Community", () => {
    const community = (loopers: number) =>
      milestones({ ...snapshot, loopers }).find((x) => x.key === "loopers")
    expect(community(241)).toMatchObject({
      title: "1K registered wallets",
      current: 241,
      target: 1000,
      percent: 24.1,
    })
    expect(community(999)).toMatchObject({
      percent: 99.9,
      status: "In progress",
    })
    expect(community(1000)).toMatchObject({ percent: 100, status: "Completed" })
  })
  it("reuses only the remaining snapshot lifetime", () => {
    const now = Date.parse(snapshot.checkedAt)
    expect(milestoneFreshness(snapshot.checkedAt, now + 120_000)).toBe(180_000)
    expect(milestoneFreshness(snapshot.checkedAt, now + 320_000)).toBe(0)
    expect(milestoneFreshness(undefined, now)).toBe(0)
  })
  it("moves the featured target at completion and clamps completed progress", () => {
    const all = milestones(snapshot)
    expect(all.filter((x) => x.featured).map((x) => x.target)).toEqual([50000])
    expect(all.find((x) => x.target === 15000)).toMatchObject({
      status: "Completed",
      percent: 100,
    })
  })
  it("never rounds up a partial reward to completion", () => {
    expect(milestones(snapshot).find((x) => x.key === "hny")).toMatchObject({
      status: "In progress",
      percent: 99.9,
    })
  })
  it("keeps unavailable HNY separate from a zero payout", () => {
    expect(
      milestones({ ...snapshot, hny: null }).find((x) => x.key === "hny")
        ?.status
    ).toBe("Unavailable")
  })
})
