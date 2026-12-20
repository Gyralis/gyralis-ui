import React, { type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { isParticipationRoute } from "@/lib/participation/routes"
import DashboardLayout from "@/app/(general)/(participation)/dashboard/layout"
import DashboardLoading from "@/app/(general)/(participation)/dashboard/loading"
import DashboardPage from "@/app/(general)/(participation)/dashboard/page"
import ParticipationLayout from "@/app/(general)/(participation)/layout"
import GeneralLayout from "@/app/(general)/layout"

const getData = vi.hoisted(() => vi.fn())
vi.mock("@/lib/dashboard", () => ({ getDashboardPageData: getData }))
vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({}),
}))
vi.mock("@/components/layout/site-header", () => ({
  SiteHeader: () => <header>Legacy header</header>,
}))
vi.mock("@/components/layout/footer", () => ({
  Footer: () => <footer>Legacy footer</footer>,
}))
vi.mock("@/components/blockchain/wallet-connect", () => ({
  WalletConnect: () => <button>Wallet</button>,
}))
vi.mock("@/components/participation/season-context", () => ({
  SeasonProvider: ({ children }: { children: ReactNode }) => children,
}))
vi.mock("@/components/participation/right-side", () => ({
  RightSide: () => <aside>Activity</aside>,
  RightSideToggle: () => <button>Toggle activity</button>,
  SeasonSummary: () => null,
}))

function render(children: ReactNode) {
  return renderToStaticMarkup(
    <GeneralLayout>
      <ParticipationLayout>
        <DashboardLayout>{children}</DashboardLayout>
      </ParticipationLayout>
    </GeneralLayout>
  )
}

describe("Dashboard layout", () => {
  beforeEach(() => vi.stubGlobal("React", React))
  afterEach(() => vi.unstubAllGlobals())

  it("shares the app header and sidebar from the loading state onward", () => {
    expect(isParticipationRoute("/dashboard")).toBe(true)
    expect(isParticipationRoute("/")).toBe(false)
    const html = render(<DashboardLoading />)
    expect(html.match(/class="p-topbar"/g)).toHaveLength(1)
    expect(html.match(/<main /g)).toHaveLength(1)
    expect(html).toMatch(/<a [^>]*aria-current="page"[^>]*href="\/dashboard"/)
    expect(html).toContain("Toggle activity")
    expect(html).not.toMatch(
      /Legacy header|Legacy footer|Dashboard sections|dashboard-header.png/
    )
  })

  it("keeps the four scroll destinations labelled and in order without a second menu", async () => {
    getData.mockResolvedValueOnce({
      coverage: { cached: [], unavailable: [] },
      filters: { periodsBack: 7 },
      overview: {
        globalUniqueRegisteredUsers: 241,
        globalUniqueClaimUsers: 183,
        totalRegistrations: 21325,
        totalClaims: 18957,
        claimParticipationRatePercent: 88.9,
      },
      tokenSummaries: [],
      loopSummaries: [
        {
          loopKey: "1hive",
          meta: {
            title: "1Hive Gardens",
            chainName: "Gnosis",
            tokenSymbol: "HNY",
            logoSrc: "/gardens-logo.png",
          },
          uniqueUserCount: 55,
          totalRegistrationsCount: 5348,
          totalClaimsCount: 4824,
          claimParticipationRatePercent: 90.2,
          totalClaimedAmount: "142.681",
          totalDistributedAmount: "156.234",
          totalUnclaimedAmount: "13.553",
        },
        {
          loopKey: "rwagmi",
          meta: {
            title: "RWAGMI Token Launcher",
            chainName: "Base",
            tokenSymbol: "RWAGMI",
            logoSrc: "/rwagmi-logo.png",
          },
          uniqueUserCount: 57,
          totalRegistrationsCount: 1977,
          totalClaimsCount: 1787,
          claimParticipationRatePercent: 90.39,
          totalClaimedAmount: "735912.6015",
          totalDistributedAmount: "790128.5418",
        },
      ],
      charts: { periods: [] },
      tables: {
        periodSummary: [
          {
            loopKey: "1hive",
            loopName: "1Hive Gardens",
            period: 226,
            periodEndedLongLabel: "December 18, 2026",
            registrations: 23,
            claims: 22,
            claimRatePercent: 95.65,
            newUsers: 1,
            tokenSymbol: "HNY",
            claimedAmount: "1.2",
            distributedAmount: "1.25",
            unclaimedAmount: "0.05",
          },
        ],
      },
      indexedBlocks: [],
    })
    const html = render(await DashboardPage())
    expect(html).toContain("<h1>Dashboard</h1>")
    expect(html).toContain("18,957")
    expect(html).toContain("<dt>Registrations</dt><dd>21,325</dd>")
    expect(html).toContain(
      '<dt>Claim rate</dt><dd class="is-highlighted">88.9%</dd>'
    )
    expect(html).toContain("</svg>Token distribution</h3>")
    const activity = html.split('id="loops"')[1].split("</section>")[0]
    expect(activity.match(/<thead>/g)).toHaveLength(1)
    expect(activity.match(/<th scope="row">/g)).toHaveLength(2)
    expect(
      [...activity.matchAll(/<th scope="col">([^<]+)<\/th>/g)].map(
        (match) => match[1]
      )
    ).toEqual([
      "Loop",
      "Wallets",
      "Registrations",
      "Claims",
      "Claim rate",
      "Claimed",
      "Distributed (est.)",
    ])
    expect(activity).toContain('<td class="dashboard-rate">90.2%</td>')
    expect(activity).toContain("142.681 <span>HNY</span>")
    expect(activity).toContain("156.234 <span>HNY</span>")
    expect(activity).toContain("735,912.601 <span>RWAGMI</span>")
    expect(activity).not.toContain("Unclaimed")
    expect(html).toContain(
      '<th scope="row">1Hive Gardens<span>December 18, 2026</span></th>'
    )
    expect(
      [...html.matchAll(/<h2 id="([a-z]+)-title">([^<]+)<\/h2>/g)].map(
        (match) => match.slice(1)
      )
    ).toEqual([
      ["overview", "Overview"],
      ["loops", "Loop Activity"],
      ["trends", "Charts"],
      ["details", "Period Details"],
    ])
    expect(
      html.match(/class="p-section-title dashboard-heading"/g)
    ).toHaveLength(4)
    expect(html).not.toMatch(/Dashboard sections|dashboard-header.png/)
  })
})
