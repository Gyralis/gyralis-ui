import React from "react"
import { LoopCardsData, SoneiumLoopCardsData } from "@/data/loops-data"
import { upcomingGardensLoop } from "@/data/upcoming-loops"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  LoopRequirementsContext,
  useRequirementsAction,
} from "@/lib/hooks/loops/use-loop-requirements"
import {
  activeDirectoryLoops,
  passportRequirement,
  requirementsView,
  type RequirementsTarget,
} from "@/lib/loops/loop-requirements"
import { notify } from "@/lib/notifications"
import { Dialog } from "@/components/ui/dialog"
import { RwagmiTokenEligibility } from "@/components/loops/rwagmi-token-eligibility"

import { LoopRequirementsGuide } from "./loop-requirements-dialog"

const { wallet, show } = vi.hoisted(() => ({
  wallet: { isConnected: false, address: "0x" + "a".repeat(40) },
  show: vi.fn(),
}))

vi.mock("sileo", () => ({ sileo: { show } }))
vi.mock("@rainbow-me/rainbowkit", () => ({ useConnectModal: () => ({}) }))
vi.mock("@/integrations/gitcoin-passport/hooks/use-get-score", () => ({
  useGetScore: () => ({}),
}))
vi.mock("@/integrations/gitcoin-passport/hooks/use-submit-passport", () => ({
  useSubmitPassport: () => ({}),
}))
vi.mock("wagmi", () => ({
  useAccount: () => wallet,
  useChainId: () => 8453,
  useChains: () => [],
  useSwitchChain: () => ({}),
}))

function renderGuide(
  target: RequirementsTarget,
  chainId?: number,
  id?: number
) {
  const view = requirementsView(target, chainId, id)
  if (!view) return ""
  return renderToStaticMarkup(
    <Dialog open>
      <LoopRequirementsGuide
        view={view}
        title={null}
        passportMinScore={17}
        setSelectedId={vi.fn()}
        onSetup={vi.fn()}
        onConnect={vi.fn()}
        close={vi.fn()}
      />
    </Dialog>
  )
}

describe("Loop requirements", () => {
  beforeEach(() => {
    // Vitest compiles the app's preserved JSX with the classic runtime.
    vi.stubGlobal("React", React)
    wallet.isConnected = false
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it.each(
    [...LoopCardsData, ...SoneiumLoopCardsData].filter((loop) => loop.enabled)
  )("shows entry steps for $title even without a wallet", (loop) => {
    const html = renderGuide(loop)
    expect(html).toContain(loop.title)
    expect(html).toContain("<h3>How to enter this Loop</h3>")
    expect(html).toContain("select Register")
    const header = html.split("p-requirements-details")[0]
    expect(header).not.toContain(`>${loop.chainName}<`)
    expect(html).toMatch(
      /<button[^>]*aria-haspopup="dialog"[^>]*>Open GyraHub<\/button>/
    )
    expect(html).not.toContain("/integration/gitcoin-passport")
    expect(html).not.toContain('role="tablist"')
    expect(html).not.toContain("/eligibilities")
    expect(html.match(/<li>/g)).toHaveLength(3)
    expect(html).toContain("Human Passport score of 17 or higher")
    if (loop.eligibilityUrl) {
      expect(html).toContain(
        `href="${loop.eligibilityUrl}" target="_blank" rel="noopener noreferrer"`
      )
    }
  })

  it("opens Gardens settings without changing the 1Hive or active Loop requirements", () => {
    const guide = renderGuide(upcomingGardensLoop)
    expect(guide).toContain("Members of any Gardens community")
    expect(guide).toContain("How to enter this Loop")
    expect(guide).toContain("Human Passport score of 17 or higher")
    expect(guide).toContain("Gardens community address")
    expect(guide).toContain(">Connect wallet</button>")
    expect(guide).not.toMatch(/Test mode|Send test notification/)
    expect(guide).not.toContain(">Register</button>")
    wallet.isConnected = true
    expect(renderGuide(upcomingGardensLoop)).toContain(
      ">Check membership</button>"
    )
    const fixed = renderGuide(
      LoopCardsData.find((loop) => loop.gardensCommunity === "1hive")!
    )
    expect(fixed).toContain("Join 1Hive")
    expect(fixed).not.toContain("Gardens community address")
    expect(renderGuide("all")).not.toContain(upcomingGardensLoop.title)
  })

  it("shows the whole enabled roster in the general guide and only the selected instructions", () => {
    for (const loop of activeDirectoryLoops()) {
      const html = renderGuide("all", 100, loop.id)
      expect(html.match(/role="tab"/g)).toHaveLength(
        activeDirectoryLoops().length
      )
      expect(html).not.toMatch(/True Loopers|Markee/)
      expect(html.match(/<li>/g)).toHaveLength(3)
      for (const item of activeDirectoryLoops()) {
        expect(html).toContain(`aria-label="${item.title}"`)
        if (item.eligibilityUrl)
          expect(html.includes(item.eligibilityUrl)).toBe(item.id === loop.id)
      }
    }
  })

  it("resets an unavailable tab when changing networks and excludes inactive cards", () => {
    const html = renderGuide("all", 1868, 9)
    expect(html.match(/role="tab"/g)).toHaveLength(2)
    expect(html).toContain("Soneium Hourly Loop")
    expect(html).toContain(
      "50 claims in total across 1Hive Gardens and Blockscout Merits"
    )
    expect(html).not.toContain("Launch token")
    for (const loop of LoopCardsData.filter((item) => !item.enabled)) {
      expect(requirementsView(loop)).toBeNull()
    }
  })

  it("does not invent a minimum when the server only needs a synced score", () => {
    expect(passportRequirement(0)).toContain("synced Human Passport")
    expect(passportRequirement(NaN)).not.toContain("NaN")
  })

  it("offers wallet connection before setup and renders the existing token form in place", () => {
    const rwagmi = LoopCardsData.find(
      (item) => item.eligibilityProvider === "rwagmi"
    )!
    expect(renderGuide(rwagmi)).toContain(">Connect wallet</button>")
    wallet.isConnected = true
    expect(renderGuide(rwagmi)).toContain(">Set up RWAGMI</button>")
    const html = renderToStaticMarkup(
      <Dialog open>
        <RwagmiTokenEligibility variant="form" compact onDone={vi.fn()} />
      </Dialog>
    )
    expect(html).toContain("Your RWAGMI token")
    expect(html).toContain("Check and Save")
    expect(html).toContain("Token address")
  })

  it("opens the exact Loop from its notification without navigating", () => {
    const loop = LoopCardsData.find(
      (item) => item.eligibilityProvider === "gardens"
    )!
    const open = vi.fn()
    function Notice() {
      const link = useRequirementsAction(
        loop.chainId,
        loop.address?.toLowerCase()
      )
      notify({ title: "Not eligible yet", type: "warning", link })
      return null
    }
    renderToStaticMarkup(
      <LoopRequirementsContext.Provider value={open}>
        <Notice />
      </LoopRequirementsContext.Provider>
    )
    const button = show.mock.calls[0][0].button as {
      title: string
      onClick: () => void
    }
    expect(button.title).toBe("How to enter")
    expect(open).not.toHaveBeenCalled()
    button.onClick()
    expect(open).toHaveBeenCalledWith(loop)
  })
})
