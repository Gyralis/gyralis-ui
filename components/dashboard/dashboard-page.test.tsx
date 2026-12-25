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
const theme = vi.hoisted(() => ({ resolvedTheme: "dark", setTheme: vi.fn() }))
vi.mock("next-themes", () => ({ useTheme: () => theme }))
vi.mock("@/lib/hooks/use-is-mounted", () => ({ useIsMounted: () => true }))
vi.mock("@/lib/dashboard", () => ({ getDashboardPageData: getData }))
vi.mock("@/components/ui/tooltip", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/ui/tooltip")>()),
  TooltipContent: ({ children }: React.PropsWithChildren) => (
    <span role="tooltip">{children}</span>
  ),
}))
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
  afterEach(() => {
    theme.resolvedTheme = "dark"
    vi.unstubAllGlobals()
  })

  it.each([
    ["dark", "light"],
    ["light", "dark"],
  ])("offers a switch from %s to %s in the sidebar footer", (current, next) => {
    theme.resolvedTheme = current
    const html = render(<DashboardLoading />)
    expect(html).toContain('class="participation-app participation-theme"')
    const footer = html
      .split('class="p-sidebar-social"')[1]
      .split("</footer>")[0]
    expect(footer).toContain(`aria-label="Switch to ${next} mode"`)
    expect(footer.indexOf("p-theme-toggle")).toBeGreaterThan(
      footer.indexOf("· v.3.0")
    )
  })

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

  it("links to the Gyralis site and social accounts at the bottom of the sidebar", () => {
    const sidebar = render(<DashboardLoading />).split("</aside>")[0]
    const footer = sidebar.split('class="p-sidebar-social"')[1]
    expect(sidebar).not.toMatch(/About Gyralis|>Docs</)
    expect(sidebar).toContain(
      'href="https://github.com/orgs/Gyralis/repositories" target="_blank"'
    )
    expect(sidebar).toMatch(/>GitHub<svg [^>]*class="p-sidebar-external"/)
    expect(footer).toContain('class="p-sidebar-social-logo"')
    expect(
      [...footer.matchAll(/<a href="([^"]+)" aria-label="([^"]+)"/g)].map(
        (match) => match.slice(1)
      )
    ).toEqual([
      ["https://www.gyralis.xyz/", "Gyralis website"],
      ["https://discord.gg/9shxYYHsaT", "Gyralis Discord"],
      ["https://x.com/gyralis_xyz", "Gyralis on X"],
    ])
    expect(footer).toContain("· v.3.0")
  })

  it("keeps the four scroll destinations labelled and in order without a second menu", async () => {
    getData.mockResolvedValueOnce({
      coverage: { cached: [], unavailable: [] },
      filters: { periodsBack: 7 },
      overview: {
        retention: {
          networks: ["Base", "Gnosis"],
          thresholds: [
            { minimum: 10, wallets: 90 },
            { minimum: 30, wallets: 42 },
            { minimum: 100, wallets: 8 },
          ],
          active30Days: 79,
        },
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
        {
          loopKey: "blockscout",
          meta: {
            title: "Blockscout Merits",
            chainName: "Gnosis",
            tokenSymbol: "HNY",
            logoSrc: "/blockscout-logo.png",
          },
          uniqueUserCount: 1,
          totalRegistrationsCount: 1,
          totalClaimsCount: 0,
          claimParticipationRatePercent: 0,
          totalClaimedAmount: "0",
          totalDistributedAmount: "0",
        },
      ],
      charts: { periods: [] },
      tables: {
        periodSummary: [
          ["1hive", "1Hive Gardens", "HNY"],
          ["markee-gardens", "Markee Gardens", "MARKEE"],
          ["rwagmi", "RWAGMI Token Launcher", "RWAGMI"],
          ["true-loopers", "True Loopers", "USDCx"],
          ["blockscout", "Blockscout Merits", "HNY"],
        ].map(([loopKey, loopName, tokenSymbol]) => ({
          loopKey,
          loopName,
          tokenSymbol,
          period: 226,
          periodEndedLongLabel: "December 18, 2026",
          registrations: 23,
          claims: 22,
          claimRatePercent: 95.65,
          newUsers: 1,
          claimedAmount: "1.2",
          distributedAmount: "1.25",
          unclaimedAmount: "0.05",
        })),
      },
      indexedBlocks: [],
    })
    const html = render(await DashboardPage())
    expect(html).toContain("<h1>Dashboard</h1>")
    expect(html).toContain("18,957")
    expect(html).toContain("<dt>10+ claims</dt><dd>90</dd>")
    expect(html).toContain("<dt>30+ claims</dt><dd>42</dd>")
    expect(html).toContain("<dt>100+ claims</dt><dd>8</dd>")
    const retention = html
      .split('class="dashboard-retention p-surface"')[1]
      .split("</article>")[0]
    expect(retention).toContain("<dt>Active in 30 days<button")
    expect(retention).toContain('aria-label="How active wallets are counted"')
    expect(retention).toContain(
      '<span role="tooltip">Unique wallets across Base and Gnosis. Claim totals are all time. Active wallets registered or claimed in the last 30 days.</span></dt><dd>79</dd>'
    )
    expect(retention).not.toContain("dashboard-caption")
    expect(html).toContain("<dt>Registrations</dt><dd>21,325</dd>")
    expect(html).toContain(
      '<dt>Claim rate</dt><dd class="is-highlighted">88.9%</dd>'
    )
    expect(html).toContain("</svg>Token distribution</h3>")
    const activity = html.split('id="loops"')[1].split("</section>")[0]
    expect(activity.match(/<thead>/g)).toHaveLength(1)
    expect(activity.match(/<th scope="row">/g)).toHaveLength(3)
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
      "Avg. per claim",
      "Distributed (est.)",
    ])
    expect(activity).toContain('<td class="dashboard-rate">90.2%</td>')
    expect(activity).toContain("142.681 <span>HNY</span>")
    expect(activity).toContain("156.234 <span>HNY</span>")
    expect(activity).toContain("735,912.601 <span>RWAGMI</span>")
    expect(activity).toContain("0.0295773 <span>HNY</span>")
    expect(activity).toContain("411.815 <span>RWAGMI</span>")
    expect(activity).toContain("0 <span>HNY</span></td><td>—</td>")
    expect(activity).not.toContain("Unclaimed")
    const details = html.split('id="details"')[1].split("</section>")[0]
    expect(details).toContain("Up to 7 per active Loop")
    expect(details).toContain("RWAGMI Token Launcher")
    expect(details).toContain("Blockscout Merits")
    expect(details).not.toMatch(/Markee Gardens|True Loopers/)
    expect(details).toContain(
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
