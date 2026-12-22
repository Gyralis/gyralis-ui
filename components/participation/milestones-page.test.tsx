import React from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { MilestonesPage, MilestoneSpotlight } from "./milestones-page"

beforeEach(() => {
  vi.stubGlobal("React", React)
})
afterEach(() => {
  vi.unstubAllGlobals()
})
function renderSpotlight(claims: number, loopers = 241, hny = 418.377) {
  return renderToStaticMarkup(
    <MilestoneSpotlight
      data={{
        networks: ["Gnosis"],
        unavailable: ["Base"],
        cached: [],
        claimers: 181,
        registrations: 18000,
        checkedAt: "2026-12-18",
        claims,
        loopers,
        hny,
        personal: null,
      }}
    />
  )
}

it("uses one shared card style for Claim Together, Community and Distribution", () => {
  const html = renderSpotlight(16196)
  expect(html.match(/class="ms-goal p-surface"/g)).toHaveLength(3)
  expect(html).toContain("Claim together")
  expect(html).toContain("Community")
  expect(html).toContain("Distribution")
  expect(html).toContain("Road to 25K claims")
  expect(html.match(/25K claims</g)).toHaveLength(1)
  expect(html).not.toContain("<img")
  expect(html).toContain("16,196")
  expect(html).toContain("1K registered wallets")
  expect(html).toContain("241</strong> / 1,000")
  expect(html).toContain('aria-valuenow="24.1"')
  expect(html).toContain("500 HNY claimed")
  expect(html).toContain("418.377</strong> / 500 HNY")
  expect(html).toContain("64.7% complete")
})

it("presents goals and history as read-only milestones", () => {
  const html = renderSpotlight(16196)
  expect(html.match(/<article /g)).toHaveLength(3)
  expect(html).toContain('<li class="ms-step"')
  expect(html).not.toMatch(/<button|role="button"|aria-haspopup|tabindex=/i)
})

it("features the next claim goal when a target is reached", () => {
  const html = renderSpotlight(25000)
  expect(html).toContain("Road to 50K claims")
  expect(html).toContain("<strong>25K claims</strong>")
  expect(html).not.toContain("Road to 25K claims")
  expect(html).not.toContain("Upcoming claim milestones")
})

it("separates completed and upcoming claims and skips empty groups", () => {
  const html = renderSpotlight(16196)
  const [before, upcoming] = html.split("<h2>Upcoming claim milestones</h2>")
  expect(before).toContain("<h2>Completed claim milestones</h2>")
  expect(before).toContain("<strong>10K claims</strong>")
  expect(before).toContain("<strong>15K claims</strong>")
  expect(upcoming).toContain("<strong>50K claims</strong>")
  expect(renderSpotlight(9999)).not.toContain("Completed claim milestones")
})

it("marks achieved wallet and HNY goals while keeping their progress bars", () => {
  const html = renderSpotlight(16196, 1000, 501)
  expect(html.match(/class="ms-reached"/g)).toHaveLength(2)
  expect(html.match(/Goal reached/g)).toHaveLength(2)
  expect(html.match(/role="progressbar"/g)).toHaveLength(3)
  expect(html.match(/aria-valuenow="100"/g)).toHaveLength(2)
})

it("reserves the real three-card grid and refresh slot without displaying false zeros", () => {
  const client = new QueryClient()
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MilestonesPage />
    </QueryClientProvider>
  )
  expect(html).toContain('class="p-milestones-grid" role="status"')
  expect(html).toContain(
    "See what the Gyralis community has achieved together."
  )
  expect(html).toContain("Loading community progress")
  expect(html).toContain("ms-refresh")
  expect(html.match(/data-metric="(claims|loopers|hny)"/g)).toHaveLength(3)
  expect(html.match(/class="ms-meter"/g)).toHaveLength(3)
  expect(html).not.toContain("0% complete")
  expect(html).not.toContain('role="progressbar"')
  client.clear()
})
