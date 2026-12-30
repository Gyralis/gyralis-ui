import { createElement, Fragment } from "react"
import {
  QueryClient,
  QueryClientProvider,
  QueryObserver,
} from "@tanstack/react-query"
import { generatePrizePoolMerkleTree } from "local-season-merkle"
import { EditionState, ParticipantStatus } from "local-season-sdk"
import { renderToStaticMarkup } from "react-dom/server"
import { zeroAddress, zeroHash } from "viem"
import { gnosis } from "viem/chains"
import { expect, test, vi } from "vitest"

import {
  currentSeason,
  findSeason,
  findUiSeason,
  gnosisMock,
  seasonList,
  seasons,
  uiSeason,
} from "@/config/gnosis-season.mjs"
import { editions } from "@/config/gnosis-settings.mjs"
import { notify } from "@/lib/notifications"
import { seasonGames } from "@/lib/participation/season-games"
import * as actions from "@/lib/season-pool/client"
import { readSeasonPool, sendSeasonAction } from "@/lib/season-pool/client"
import {
  gnosisDeployment,
  withResults,
  withSeasonProofs,
} from "@/lib/season-pool/deployment"
import {
  exitAction,
  remainingTime,
  seasonCancellation,
} from "@/lib/season-pool/entry"
import {
  createGnosisDeploymentReader,
  discoverGnosisSeason,
} from "@/lib/season-pool/gnosis"
import {
  seasonQueryOptions,
  useLocalSeason,
} from "@/lib/season-pool/use-local-season"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import { GamesPage } from "@/components/participation/games-page"
import { LocalSeasonPanel } from "@/components/participation/local-season-panel"
import { LocalSeasonProvider } from "@/components/participation/local-season-provider"
import { LocalSeasonSidebar } from "@/components/participation/local-season-sidebar"
import { SeasonGameDetails } from "@/components/participation/season-game-card"
import { RegistrationReview } from "@/components/participation/season-registration-dialog"

import { gnosisConfig } from "./gnosis-config.mjs"

vi.mock("@/config/local-season", () => ({
  gnosisSeasonEnabled: true,
  localSeasonEnabled: true,
  seasonNetwork: "Gnosis",
  seasonPreviewEnabled: false,
}))
vi.mock("@/lib/season-pool/use-local-season", async (original) => ({
  ...(await original()),
  useLocalSeason: vi.fn(),
}))
vi.mock("@rainbow-me/rainbowkit", () => ({
  useConnectModal: () => ({ openConnectModal: vi.fn() }),
}))
vi.mock("@/lib/notifications", () => ({ notify: vi.fn() }))
vi.mock("wagmi", () => ({
  useSwitchChain: () => ({}),
  useAccount: () => ({ address: account, chainId: gnosis.id }),
  useWalletClient: () => ({ data: { account: { address: account } } }),
}))

// Render the client-only ticket synchronously for the Games page checks.
vi.mock("next/dynamic", () => ({
  default: () => (props) => createElement(LocalSeasonPanel, props),
}))
const navigation = vi.hoisted(() => ({ params: "", search: "" }))
vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams(navigation.params),
}))
vi.mock("@/components/participation/participation-shell", () => ({
  useParticipationSearch: () => navigation.search,
}))

function renderSeason(children) {
  return renderToStaticMarkup(
    createElement(LocalSeasonProvider, null, children)
  )
}

function renderPanel(deployment, pool, onNetwork = true, showRules = false) {
  vi.mocked(useLocalSeason).mockReturnValueOnce({
    rules: findUiSeason(deployment.editionId),
    data: { deployment, pool },
    onNetwork,
    walletReady: !!pool.wallet && onNetwork,
    pending: false,
    transaction: { isPending: false },
  })
  return renderSeason(createElement(LocalSeasonPanel, { showRules }))
}

// Deliberately non-consecutive IDs and different prices, scoring and payouts.
vi.mock("@/config/gnosis-settings.mjs", async (original) => ({
  ...(await original()),
  ticketSeason: { editionId: 21, guarantee: "150", scoringSeconds: 0 },
  editions: [
    {
      editionId: 19,
      ticket: "1",
      minParticipants: 2,
      tiers: [{ winners: 2, bps: 5000 }],
      schedule: {
        early: 300,
        late: 240,
        scoring: 0,
        publication: 180,
        dispute: 180,
        claim: 600,
      },
    },
    {
      editionId: 7,
      ticket: "0.25",
      minParticipants: 3,
      tiers: [
        { winners: 1, bps: 5000 },
        { winners: 2, bps: 2500 },
      ],
      schedule: {
        early: 120,
        late: 60,
        scoring: 3600,
        publication: 120,
        dispute: 60,
        claim: 300,
      },
    },
  ],
}))

// Exercise the UI's chain-100 checks entirely offline. No signer or live RPC.
const edition = "0x1111111111111111111111111111111111111111"
const account = "0x2222222222222222222222222222222222222222"
const hash = "0x" + "ab".repeat(32)
const block = gnosisMock.factoryBlock + 1n
function fixture(rules = currentSeason) {
  const config = gnosisConfig(
    { token: gnosisMock.token, owner: account },
    1000n,
    rules
  )
  const values = {
    editionImplementation: gnosisMock.implementation,
    editions: edition,
    decimals: 6,
    totalSupply: 100_000_000n,
    config,
    state: EditionState.Scheduled,
    registeredCount: 0n,
    pool: 0n,
    snapshotBalance: 0n,
    totalClaimed: 0n,
    tiers: structuredClone(rules.tiers),
    cancelOpen: false,
    merkleRoot: zeroHash,
    disputeDeadline: 0n,
    claimDeadline: 0n,
    refundDeadline: 0n,
    entry: { registeredAt: 0n, status: ParticipantStatus.Registered },
    balanceOf: 100_000_000n,
    allowance: 0n,
  }
  const client = {
    getChainId: () => Promise.resolve(100),
    getBlock: () =>
      Promise.resolve({
        number: block,
        hash,
        timestamp: values.state === EditionState.Scheduled ? 999n : 1050n,
      }),
    getLogs: vi
      .fn()
      .mockResolvedValue([{ blockNumber: block, blockHash: hash }]),
    readContract: ({ functionName }) => Promise.resolve(values[functionName]),
    getBalance: () => Promise.resolve(1n),
  }
  return { client, values }
}

test("Games keeps the catalog, search and rules without simulated progress", async () => {
  const { client, values } = fixture()
  values.config.editionId = uiSeason.editionId
  const deployment = await createGnosisDeploymentReader(client)(
    uiSeason.editionId
  )
  const pool = await readSeasonPool(client, deployment, account)
  function renderGames(params = "", search = "") {
    navigation.params = params
    navigation.search = search
    vi.mocked(useLocalSeason).mockReturnValueOnce({
      rules: uiSeason,
      data: { deployment, pool },
      onNetwork: true,
      walletReady: true,
      transaction: {},
    })
    return renderSeason(createElement(GamesPage))
  }

  const catalog = renderGames()
  expect(catalog).toContain("Prizes &amp; Rules")
  expect(catalog).not.toMatch(
    /s-game-card-progress|Review lasts|Season preview/
  )
  for (const game of seasonGames) {
    expect(catalog).toContain(game.title)
    const details = renderToStaticMarkup(
      createElement(SeasonGameDetails, { game })
    )
    expect(details).toContain(game.how)
    expect(details).not.toContain("s-game-detail-progress")
  }
  const filtered = renderGames("", "weekend ritual")
  expect(filtered).toContain("Weekend Ritual")
  expect(filtered).not.toContain("All Season Long")
  const rules = renderGames("view=prizes")
  expect(rules).toContain("Review lasts")
  expect(rules).not.toContain("s-season-games-grid")
})

test("the UI waits for its configured factory ID without an operator plan", async () => {
  const { client, values } = fixture()
  expect(findUiSeason(null)).toEqual(uiSeason)
  expect(findUiSeason("021")).toBeUndefined()
  expect(findSeason(uiSeason.editionId)).toBeUndefined()
  values.editions = zeroAddress
  const read = createGnosisDeploymentReader(client)
  expect(await read(uiSeason.editionId)).toBeNull()
  const calls = vi.spyOn(client, "readContract")
  expect(await read(uiSeason.editionId)).toBeNull()
  expect(calls.mock.calls.map(([r]) => r.functionName)).toEqual(["editions"])
  vi.mocked(useLocalSeason).mockReturnValueOnce({
    waiting: { editionId: uiSeason.editionId },
    rules: uiSeason,
  })
  const waiting = renderSeason(createElement(LocalSeasonPanel))
  expect(waiting).toContain("Awaiting launch")
  expect(waiting).toContain("150")
  expect(waiting).not.toMatch(
    /January 2027|Guaranteed prize pool|Prize target|>Register<|19 players/
  )
  values.editions = edition
  values.config.editionId = uiSeason.editionId
  values.config.ticketPrice = 750000n
  values.config.startsAt = 1200n
  values.state = EditionState.Registering
  values.pool = 2250000n
  const deployment = await read(uiSeason.editionId)
  const pool = await readSeasonPool(client, deployment, account)
  const html = renderPanel(deployment, pool, true, true)
  expect(html).toContain("Gnosis")
  expect(html).toContain("Review lasts 3 minutes")
  expect(html).toContain("10 minutes to claim")
  expect(html).toContain("2 × 50%")
  expect(html).not.toMatch(/Mock Season|Scores are simulated|Anvil/)
  expect(html).toContain("0.75 mUSDC")
  expect(html).toContain("2.25 mUSDC")
  expect(html).toContain("150<span> mUSDC</span>")
  expect(html).not.toMatch(/Prize target|Funded target/)
  expect(html).toContain("January 1970")
  expect(html).toContain(">Register</button>")
  values.config.protocolFeeBps = 50
  await expect(readSeasonPool(client, deployment, account)).rejects.toThrow(
    /fees/
  )
})

test("a confirmed Gnosis proof permits claiming without a standings file", async () => {
  const { client, values } = fixture()
  values.config.editionId = uiSeason.editionId
  values.entry.registeredAt = 1001n
  values.state = EditionState.ClaimsOpen
  values.snapshotBalance = 2_000_000n
  values.prizeOf = 1_000_000n
  const deployment = await discoverGnosisSeason(client)
  const { root, proofs } = generatePrizePoolMerkleTree(
    [{ address: account, rank: 1 }],
    values.tiers,
    values.snapshotBalance
  )
  values.merkleRoot = root
  const results = {
    chainId: 100,
    edition,
    editionId: uiSeason.editionId,
    deploymentBlockHash: hash,
    snapshotBlockHash: hash,
    root,
    proofs: { [account]: { ...proofs[account], prize: "1000000" } },
  }
  const read = async (patch = {}) =>
    (
      await readSeasonPool(
        client,
        withSeasonProofs(deployment, { ...results, ...patch }),
        account
      )
    ).wallet.claimsOpen
  expect(await read()).toBe(true)
  expect(await read({ editionId: 123 })).toBe(false)
  expect(await read({ deploymentBlockHash: zeroHash })).toBe(false)
  expect(await read({ root: zeroHash })).toBe(false)
  expect(
    await read({
      proofs: { [account]: { rank: 1, prize: "1000000", proof: [hash] } },
    })
  ).toBe(false)
  values.prizeOf = 999n
  expect(await read()).toBe(false)
})

test("only configured IDs are selectable, with the first edition as default", () => {
  expect(findSeason(null)).toBe(currentSeason)
  expect(findSeason("7")).toBe(seasons[1])
  for (const invalid of ["", "07", "7.0", "17", "../7"])
    expect(findSeason(invalid)).toBeUndefined()
})

test("invalid schedules, duplicate ids, fees and payouts are rejected", () => {
  const first = editions[0]
  expect(seasonList.safeParse([first, first]).success).toBe(false)
  for (const patch of [
    { editionId: 0 },
    { ticket: "-1" },
    { ticket: "0.0000001" },
    { ticket: "0" },
    { minParticipants: 1 },
    { tiers: [{ winners: 2, bps: 4999 }] },
    { schedule: { ...first.schedule, publication: 0 } },
    { schedule: { ...first.schedule, dispute: 59 } },
    { schedule: { ...first.schedule, claim: 179 } },
    { schedule: { ...first.schedule, scoring: -1 } },
  ])
    expect(seasonList.safeParse([{ ...first, ...patch }]).success).toBe(false)
})

test("reject mismatched prizes, deadlines or scoring before wallet actions", async () => {
  const { client, values } = fixture()
  const deployment = await discoverGnosisSeason(client, currentSeason.editionId)
  await expect(
    readSeasonPool(client, { ...deployment, scoringEndsAt: 1541 }, account)
  ).rejects.toThrow(/schedule/)
  values.config.claimWindow++
  await expect(readSeasonPool(client, deployment, account)).rejects.toThrow(
    /schedule/
  )
  values.config.claimWindow--
  values.tiers[0].bps--
  await expect(readSeasonPool(client, deployment, account)).rejects.toThrow(
    /prizes/
  )
})

test("countdowns use the two largest units and stop at zero", () => {
  expect(remainingTime(604800n, 0n)).toBe("7d 0h")
  expect(remainingTime(604800n, 1n)).toBe("6d 23h")
  expect(remainingTime(86400n, 1n)).toBe("23h 59m")
  expect(remainingTime(3600n, 0n)).toBe("1h 0m")
  expect(remainingTime(3600n, 1n)).toBe("59:59")
  expect(remainingTime(60n, 61n)).toBe("00:00")
})

test("the season ticket offers a single Register action with or without allowance", async () => {
  const { client, values } = fixture()
  values.state = EditionState.Registering
  values.cancelOpen = true
  const deployment = await discoverGnosisSeason(client, currentSeason.editionId)
  const panel = async (address) =>
    renderPanel(deployment, await readSeasonPool(client, deployment, address))
  for (const wallet of [undefined, account]) {
    const html = await panel(wallet)
    expect(html).toContain("Gyralis Claiming Season")
    expect(html).toContain(">Prize pool</small>")
    expect(html).toContain("January 1970")
    expect(html).not.toMatch(
      /January 2027|Guaranteed prize pool|\d+ players?\b/
    )
    expect(html).toContain("1 mUSDC")
    expect(html.match(/>Register<\/button>/g)).toHaveLength(1)
    const [stub, body] = html.split('class="s-ticket-body"')
    expect(stub).toContain('data-registered="false"')
    expect(stub).toContain(">Register</button>")
    expect(stub).toContain('aria-haspopup="dialog"')
    expect(stub).toContain('aria-expanded="false"')
    expect(stub).toContain(
      'Season<span class="s-ticket-edition">Beta Edition</span>'
    )
    const [copy, metrics] = body.split('class="s-hero-metrics"')
    expect(copy).toContain("Early ticket")
    expect(copy).not.toContain("s-ticket-late-countdown")
    expect(copy).toContain("+5 SP")
    expect(copy.replace(/<[^>]*>/g, " ")).toMatch(
      /Join the season\s+·\s+04:10\s+left/
    )
    expect(copy).not.toMatch(/Beta Edition|Funded pool|January 1970/)
    expect(metrics).toContain("January 1970")
    expect(metrics).toContain("0<span> mUSDC</span>")
    expect(body).toContain(
      new Date(Number(values.config.startsAt) * 1000).toISOString()
    )
    expect(html).not.toMatch(/Approve|View Season|gnosisscan|Factory|Step 1/)
  }
  values.allowance = values.config.ticketPrice
  expect(await panel(account)).toContain(">Register</button>")
  values.entry.registeredAt = 1001n
  const registered = await panel(account)
  expect(registered).toContain('data-registered="true"')
  expect(registered).toContain("You’re registered for this season.")
  expect(registered).toContain("Season starts in")
  expect(registered).toContain(">04:10</time>")
  expect(registered).not.toContain("Join the season")
  expect(registered).not.toMatch(/Cancel registration|Cancel within/)
  expect(registered).not.toContain("Claim daily. Compete. Win.")
  values.cancelOpen = false
  expect(await panel(account)).not.toMatch(/>Register<|Cancel registration/)
})

test("registration modal follows the current wallet, funds and allowance through re-entry", async () => {
  const { client, values } = fixture()
  values.state = EditionState.Registering
  values.cancelOpen = true
  const deployment = await discoverGnosisSeason(client, currentSeason.editionId)
  const panel = async (address, onNetwork = true) =>
    renderPanel(
      deployment,
      await readSeasonPool(client, deployment, address),
      onNetwork
    )
  // Render the portal inline to check which action the ticket actually passes to the modal.
  const content = vi
    .spyOn(DialogContent, "render")
    .mockImplementation(({ children }) => children)
  try {
    const guest = await panel(undefined, false)
    expect(guest).toMatch(/<button[^>]*aria-busy="false"[^>]*>Connect wallet</)
    expect(guest).not.toMatch(
      /disabled=""|Approve and Register|Switch to Gnosis/
    )
    const wrongChain = await panel(account, false)
    expect(wrongChain).toContain("Switch to Gnosis")
    expect(wrongChain).not.toContain("s-entry-actions")
    values.balanceOf = 0n
    const unfunded = await panel(account)
    expect(unfunded).toContain("Insufficient mUSDC.")
    expect(unfunded).toMatch(/disabled=""[^>]*>Register</)
    values.balanceOf = values.config.ticketPrice
    client.getBalance = async () => 0n
    const gasless = await panel(account)
    expect(gasless).toContain("You need xDAI for gas.")
    expect(gasless).toMatch(/disabled=""[^>]*>Register</)
    client.getBalance = async () => 1n
    const funded = await panel(account)
    expect(funded).toContain(">Approve and Register</button>")
    expect(funded).not.toContain('disabled=""')
    values.allowance = values.config.ticketPrice
    expect(await panel(account)).toContain(
      'aria-busy="false">Register</button>'
    )
    values.entry.registeredAt = 1001n
    const registered = await panel(account)
    expect(registered).toContain("You’re registered for this season.")
    expect(registered).not.toContain("s-entry-actions")
    values.entry.status = ParticipantStatus.Cancelled
    values.allowance = 0n
    const cancelled = await panel(account)
    expect(cancelled).toContain(">Approve and Register</button>")
    expect(cancelled).not.toContain('disabled=""')
  } finally {
    content.mockRestore()
  }
})

test("ticket and both sidebar layouts share one season and hide cancellation outside its window", async () => {
  const { client, values } = fixture()
  values.state = EditionState.Registering
  values.registeredCount = 3n
  values.cancelOpen = true
  const deployment = await discoverGnosisSeason(client, currentSeason.editionId)
  const show = (pool, options = {}) => {
    const hook = vi.mocked(useLocalSeason)
    hook.mockClear()
    hook.mockReturnValueOnce({
      rules: currentSeason,
      data: { deployment, pool },
      onNetwork: true,
      walletReady: true,
      transaction: {},
      ...options,
    })
    const html = renderSeason(
      createElement(
        Fragment,
        null,
        createElement(LocalSeasonSidebar, { summary: true }),
        createElement(LocalSeasonSidebar),
        createElement(LocalSeasonPanel)
      )
    )
    expect(hook).toHaveBeenCalledTimes(1)
    return html.split('<header id="local-season"')[0]
  }
  const entry = await readSeasonPool(client, deployment, account)
  const open = show(entry)
  expect(open).toContain("Season 19")
  expect(open).toContain("Registration open")
  expect(open).not.toContain("Season Live")
  expect(open).toContain("Season starts in</dt><dd>04:10")
  expect(open).toContain("Players</dt><dd>3")
  expect(open).toContain("/games?edition=19#local-season")
  expect(open).not.toMatch(/Unregister|You’re registered/)
  expect(
    show(entry, {
      transaction: { isPending: true, variables: { type: "join" } },
    })
  ).toContain("Registering…")
  values.entry.registeredAt = 1001n
  const joined = await readSeasonPool(client, deployment, account)
  const registered = show(joined)
  expect(registered.match(/You’re registered/g)).toHaveLength(2)
  expect(registered).not.toContain('aria-haspopup="dialog"')
  expect(registered).toContain("Unregister")
  expect(registered).not.toMatch(/Cancel registration|View season ticket/)
  expect(
    show({ ...joined, wallet: null }, { checkingWallet: true })
  ).not.toMatch(/Unregister|You’re registered/)
  const late = show({ ...joined, timestamp: joined.config.startsAt })
  expect(late).toContain('s-pill is-green"><strong>Season Live</strong>')
  expect(late).toContain("Late reg closes in</dt><dd>04:00")
  expect(late).not.toContain("Late registration open")
  const lateVisitor = show({ ...entry, timestamp: entry.config.startsAt })
  expect(lateVisitor).toContain("Season Live")
  expect(lateVisitor).toContain("Late reg closes in</dt><dd>04:00")
  expect(late).not.toMatch(/Manage registration|Unregister/)
  values.cancelOpen = false
  expect(show(await readSeasonPool(client, deployment, account))).not.toContain(
    "Unregister"
  )
  values.entry.status = ParticipantStatus.Cancelled
  const cancelled = show(await readSeasonPool(client, deployment, account))
  expect(cancelled).toContain("View season ticket")
  expect(cancelled).toContain("You’ve unregistered")
  values.state = EditionState.RegistrationClosed
  const closed = show(await readSeasonPool(client, deployment, account))
  expect(closed).toContain("Registration closed")
  expect(closed).not.toMatch(
    /Unregister|Registration open|Season Live|Late reg closes in/
  )
})

test("Unregister and the refund terms stay inside the collapsed sidebar dropdown", async () => {
  const { client, values } = fixture()
  values.state = EditionState.Registering
  values.cancelOpen = true
  values.entry.registeredAt = 1001n
  const deployment = await discoverGnosisSeason(client, currentSeason.editionId)
  const pool = await readSeasonPool(client, deployment, account)
  const mutate = vi.fn()
  function review(options = {}) {
    vi.mocked(useLocalSeason).mockReturnValueOnce({
      data: { deployment, pool },
      onNetwork: true,
      walletReady: true,
      transaction: { mutate },
      ...options,
    })
    return renderSeason(createElement(LocalSeasonSidebar))
  }
  const html = review()
  expect(html).not.toMatch(/aria-haspopup|Cancel registration\?/)
  const dropdown = html.match(
    /<details class="s-manage-registration">(.*?)<\/details>/
  )?.[1]
  expect(dropdown).toContain(">Manage registration ")
  expect(dropdown).toContain("04:10")
  expect(dropdown).toContain("full refund of 1 mUSDC")
  expect(dropdown).toContain('class="p-button danger">Unregister</button>')
  expect(html.replace(dropdown, "")).not.toMatch(/Unregister|full refund/)
  expect(review({ walletReady: false })).toMatch(/disabled=""[^>]*>Unregister</)
  expect(review({ onNetwork: false })).not.toContain(">Unregister</button>")
  expect(review({ pending: true })).toMatch(/disabled=""[^>]*>Unregister</)
  expect(
    review({ transaction: { isPending: true, variables: { type: "cancel" } } })
  ).toMatch(/disabled=""[^>]*>Unregistering…/)
  expect(
    review({
      data: {
        deployment,
        pool: { ...pool, timestamp: pool.config.cancelDeadline },
      },
    })
  ).not.toContain(">Unregister</button>")
  expect(mutate).not.toHaveBeenCalled()
})

test("only confirmed entry and cancellation send one season notification each", async () => {
  const { client, values } = fixture()
  values.state = EditionState.Registering
  const deployment = await discoverGnosisSeason(client, currentSeason.editionId)
  const pool = await readSeasonPool(client, deployment, account)
  const { useLocalSeason: useRealSeason } = await vi.importActual(
    "@/lib/season-pool/use-local-season"
  )
  const cache = new QueryClient()
  const key = seasonQueryOptions(deployment.editionId, account).queryKey
  cache.setQueryData(key, { active: { deployment, pool } })
  const send = vi
    .spyOn(actions, "sendSeasonAction")
    .mockResolvedValue({ hash, blockNumber: pool.blockNumber })
  const previous = navigation.params
  navigation.params = `edition=${deployment.editionId}`
  let submit
  function Session() {
    submit = useRealSeason().transaction.mutateAsync
    return null
  }
  const render = () =>
    renderToStaticMarkup(
      createElement(
        QueryClientProvider,
        { client: cache },
        createElement(Session)
      )
    )
  try {
    vi.mocked(notify).mockClear()
    render()
    await submit({ type: "approve" })
    expect(notify).not.toHaveBeenCalled()
    await submit({ type: "join" })
    render()
    expect(notify).toHaveBeenCalledTimes(1)
    expect(notify).toHaveBeenCalledWith({
      type: "success",
      title: "Registration confirmed",
      description: "Welcome to Season 19!",
    })
    send.mockRejectedValueOnce(new Error("Wallet request declined"))
    await expect(submit({ type: "cancel" })).rejects.toThrow("declined")
    expect(notify).toHaveBeenCalledTimes(1)
    await submit({ type: "cancel" })
    expect(notify).toHaveBeenCalledTimes(2)
    expect(notify).toHaveBeenLastCalledWith({
      type: "success",
      title: "Unregistered from Season 19",
      description: "1 mUSDC was returned to your wallet.",
    })
  } finally {
    send.mockRestore()
    navigation.params = previous
    cache.clear()
  }
})

test("registration review uses the funded balance, current fee and cancellation deadline", async () => {
  const { client, values } = fixture()
  values.state = EditionState.Registering
  values.config.editionId = uiSeason.editionId
  values.registeredCount = 2n
  values.pool = 2000000n
  const deployment = await discoverGnosisSeason(client, uiSeason.editionId)
  const pool = await readSeasonPool(client, deployment, account)
  const onRegister = vi.fn()
  const review = (overrides = {}) =>
    renderToStaticMarkup(
      createElement(
        Dialog,
        { open: true },
        createElement(RegistrationReview, {
          pool,
          canSubmit: true,
          pending: false,
          issue: null,
          onRegister,
          ...overrides,
        })
      )
    )
  const html = review()
  expect(html).toContain(`Season ${uiSeason.editionId}`)
  const edition = String(uiSeason.editionId).padStart(2, "0")
  expect(html).toContain(
    `<span>Season</span><strong>${edition}</strong><small>Beta Edition</small>`
  )
  expect(html).toContain("Gyralis <small>Claiming Season</small>")
  expect(html).toContain("Early Bird Entry · +5 SP")
  expect(html).toContain("Stay registered until the season starts")
  expect(html).not.toContain("Closes in")
  expect(html).toContain("Cancel within 04:10 for a full refund.")
  expect(html).toContain("Prize pool</dt><dd>2 mUSDC")
  expect(html).toContain("Players</dt><dd>2")
  expect(html).toContain("Entry fee</dt><dd>1 mUSDC")
  expect(html).not.toMatch(/150 mUSDC|Step 1/)
  expect(html).toContain(">Approve and Register</button>")
  expect(html).toContain("First, allow the season contract to spend 1 mUSDC")
  expect(html).toMatch(/<button[^>]*aria-describedby="([^"]+)".*<span id="\1"/)
  expect(html).toMatch(/<span[^>]*class="p-info-tooltip"/)
  expect(html.match(/<button\b/g)).toHaveLength(1)
  const approved = review({
    pool: { ...pool, wallet: { ...pool.wallet, allowance: pool.price } },
  })
  expect(approved).toContain(">Register</button>")
  expect(approved).not.toMatch(/Approve and Register|p-info-tooltip/)
  for (const [stage, label] of [
    [undefined, "Checking entry…"],
    ["approvalRequest", "Approve in wallet"],
    ["approvalPending", "Waiting for approval…"],
    ["approved", "Approval confirmed"],
    ["paymentRequest", "Confirm payment in wallet"],
    ["paymentPending", "Confirming registration…"],
    ["paid", "Payment confirmed"],
  ]) {
    const progress = review({ pending: true, stage })
    expect(progress).toContain(label)
    expect(progress).toContain('aria-busy="true"')
    expect(progress).toContain('disabled=""')
    expect(progress).not.toMatch(/Closes in|Cancel within|p-info-tooltip/)
    if (stage === "paymentRequest")
      expect(progress).toContain("Pay the 1 mUSDC entry fee")
  }
  expect(review({ canSubmit: false, issue: "Insufficient mUSDC." })).toContain(
    'role="alert"'
  )
  expect(review({ pool: { ...pool, wallet: null } })).toContain(
    ">Connect wallet</button>"
  )
  const betweenBlocks = review({
    pool: { ...pool, observedAt: Date.now() - 2000 },
  })
  expect(betweenBlocks).not.toContain("Closes in")
  expect(betweenBlocks).toContain("Cancel within 04:08")
  const late = review({
    pool: { ...pool, timestamp: pool.config.cancelDeadline },
  })
  expect(late).toContain("The cancellation window has closed")
  expect(late).not.toMatch(/Early Bird Entry|Stay registered|\+5 SP/)
  const atKickoff = review({
    pool: {
      ...pool,
      timestamp: pool.config.startsAt - 1n,
      observedAt: Date.now() - 1000,
    },
  })
  expect(atKickoff).not.toContain("Early Bird Entry")
  expect(late).not.toContain("full refund")
  expect(
    review({ pool: { ...pool, timestamp: pool.config.registrationClosesAt } })
  ).toMatch(/disabled=""[^>]*>Approve and Register</)
  expect(onRegister).not.toHaveBeenCalled()
})

test("registration progress follows wallet requests and receipts and skips an existing allowance", async () => {
  const { client, values } = fixture()
  values.state = EditionState.Registering
  const deployment = await discoverGnosisSeason(client, currentSeason.editionId)
  const events = []
  const wallet = {
    account: { address: account },
    chain: gnosis,
    getChainId: async () => gnosis.id,
    request: async () => ({ hash, number: "0x1", transactions: [] }),
    writeContract: async ({ functionName }) => {
      events.push(functionName)
      return hash
    },
  }
  client.simulateContract = async (request) => ({ request })
  client.waitForTransactionReceipt = async () => {
    events.push("receipt")
    values.allowance = values.config.ticketPrice
    return { status: "success", blockNumber: block }
  }
  const join = () =>
    sendSeasonAction(
      client,
      wallet,
      deployment,
      account,
      { type: "join" },
      undefined,
      (stage) => events.push(stage)
    )
  const payment = [
    "paymentRequest",
    "register",
    "paymentPending",
    "receipt",
    "paid",
  ]
  await join()
  expect(events).toEqual([
    "approvalRequest",
    "approve",
    "approvalPending",
    "receipt",
    "approved",
    ...payment,
  ])
  events.length = 0
  await join()
  expect(events).toEqual(payment)
  events.length = 0
  values.allowance = 0n
  client.waitForTransactionReceipt = async () => ({
    status: "reverted",
    blockNumber: block,
  })
  await expect(join()).rejects.toThrow(/transaction failed/)
  expect(events).toEqual(["approvalRequest", "approve", "approvalPending"])
  events.length = 0
  values.allowance = values.config.ticketPrice
  wallet.writeContract = async () => {
    throw new Error("User rejected payment")
  }
  await expect(join()).rejects.toThrow(/rejected payment/)
  expect(events).toEqual(["paymentRequest"])
})

test("switching wallets keeps only the current edition’s public registration ticket", async () => {
  const { client, values } = fixture()
  values.state = EditionState.Registering
  values.entry.registeredAt = 1001n
  values.cancelOpen = true
  values.pool = 2000000n
  const id = currentSeason.editionId
  const deployment = await discoverGnosisSeason(client, id)
  const pool = await readSeasonPool(client, deployment, account)
  expect(pool.wallet.canCancel).toBe(true)
  const cache = new QueryClient()
  const first = seasonQueryOptions(id, account)
  cache.setQueryData(first.queryKey, { active: { deployment, pool } })
  const observer = new QueryObserver(cache, { ...first, enabled: false })
  const leave = observer.subscribe(() => {})
  try {
    const other = "0x3333333333333333333333333333333333333333"
    const next = seasonQueryOptions(id, other)
    observer.setOptions({ ...next, enabled: false })
    const pending = observer.getCurrentResult()
    expect(pending.isPlaceholderData).toBe(true)
    expect(pending.data.active.pool.wallet).toBeNull()
    expect(cache.getQueryData(next.queryKey)).toBeUndefined()
    expect(pool.wallet.account).toBe(account)
    vi.mocked(useLocalSeason).mockReturnValueOnce({
      rules: findUiSeason(id),
      data: pending.data.active,
      checkingWallet: true,
      onNetwork: true,
      transaction: {
        isPending: true,
        variables: { type: "cancel" },
        error: new Error("Previous wallet"),
      },
    })
    const html = renderSeason(createElement(LocalSeasonPanel))
    expect(html).toContain('class="s-ticket"')
    expect(html).toContain("Checking wallet…")
    expect(html).toContain("2<span> mUSDC</span>")
    expect(html).toContain(">04:10</time>")
    expect(html).not.toMatch(
      /<button|Registered|Cancel|Previous wallet|Reading the/
    )
    values.entry.registeredAt = 0n
    const nextPool = await readSeasonPool(client, deployment, other)
    cache.setQueryData(next.queryKey, {
      active: { deployment, pool: nextPool },
    })
    expect(observer.getCurrentResult().isPlaceholderData).toBe(false)
    expect(
      renderPanel(deployment, observer.getCurrentResult().data.active.pool)
    ).toContain(">Register</button>")
    observer.setOptions({
      ...seasonQueryOptions(seasons[1].editionId, other),
      enabled: false,
    })
    expect(observer.getCurrentResult().data).toBeUndefined()
  } finally {
    leave()
    cache.clear()
  }
})

test("late registration shows the final deadline and requires the right network", async () => {
  const { client, values } = fixture()
  values.state = EditionState.Registering
  const deployment = await discoverGnosisSeason(client, currentSeason.editionId)
  const pool = await readSeasonPool(client, deployment, account)
  const late = { ...pool, timestamp: pool.config.startsAt }
  const html = renderPanel(deployment, late, false)
  expect(html.replace(/<[^>]*>/g, " ")).toMatch(
    /Last chance to join\s+·\s+04:00\s+left/
  )
  expect(html).not.toMatch(/Early ticket|\+5 SP/)
  expect(html).toContain('class="s-ticket-late-countdown">· ')
  const registered = renderPanel(deployment, {
    ...late,
    wallet: { ...late.wallet, status: "Registered", canEnter: false },
  })
  expect(registered.replace(/<[^>]*>/g, " ")).toMatch(
    /Late registration\s+closes in\s+04:00/
  )
  expect(registered).not.toMatch(/Last chance|Early ticket|\+5 SP/)
  expect(registered).toContain('class="s-ticket-late-countdown">closes in ')
  expect(html.split('class="s-ticket-body"')[0]).toContain("Switch to ")
  expect(html).not.toContain(">Register</button>")
  expect(renderPanel(deployment, late)).toContain(">Register</button>")
})

test("zero entries show a cancelled Season without a refund prompt, even after expiry", async () => {
  const { client, values } = fixture()
  const deployment = await discoverGnosisSeason(client, currentSeason.editionId)
  values.refundDeadline = 1720n
  for (const state of [EditionState.RefundActive, EditionState.Ended]) {
    values.state = state
    for (const address of [undefined, account]) {
      const pool = await readSeasonPool(client, deployment, address)
      expect(seasonCancellation(pool)).toEqual({
        reason: "0 of 2 required entries.",
        message: "No one registered. No entry fees to refund.",
      })
      expect(exitAction(pool)).toBeNull()
      expect(renderPanel(deployment, pool)).not.toMatch(
        /Cancel registration|Claim refund/
      )
    }
  }
  values.refundDeadline = 0n
  expect(
    seasonCancellation(await readSeasonPool(client, deployment, account))
  ).toBeNull()
})

test("only eligible wallets see the refund countdown and button", async () => {
  const { client, values } = fixture()
  const deployment = await discoverGnosisSeason(client, currentSeason.editionId)
  values.state = EditionState.RefundActive
  values.registeredCount = 1n
  values.refundDeadline = 1650n
  const panel = async (address) =>
    renderPanel(deployment, await readSeasonPool(client, deployment, address))
  expect(await panel()).not.toContain("Claim refund")
  expect(await panel(account)).not.toContain("Claim refund")
  values.entry.registeredAt = 1001n
  const eligible = await panel(account)
  expect(eligible).toContain("Claim refund within 10:00")
  expect(eligible).toContain(">Claim refund</button>")
  for (const status of [
    ParticipantStatus.Cancelled,
    ParticipantStatus.Refunded,
  ]) {
    values.entry.status = status
    expect(await panel(account)).not.toContain("Claim refund")
  }
})

test("only a verified, unclaimed prize expires after a successful Season", async () => {
  const { client, values } = fixture()
  const deployment = await discoverGnosisSeason(client, currentSeason.editionId)
  values.state = EditionState.Ended
  values.entry.registeredAt = 1001n
  const pool = await readSeasonPool(client, deployment, account)
  const panel = () => renderPanel(deployment, pool)
  expect(panel()).not.toContain("Prize expired")
  pool.wallet.award = { rank: 2, prize: "500000", proof: [] }
  const missed = panel()
  expect(missed).toContain("Prize expired")
  expect(missed).toContain(
    "The claim window for your 0.5 mUSDC prize has closed."
  )
  expect(missed).not.toContain(">Registered<")
  pool.wallet.status = "Claimed"
  expect(panel()).toContain(">Claimed<")
  expect(panel()).not.toContain("Prize expired")
  pool.wallet.status = "Registered"
  pool.refundDeadline = 1000n
  expect(panel()).not.toContain("Prize expired")
})

test("the previous refund edition stays accessible while a new season runs", async () => {
  const { client, values } = fixture(seasons[1])
  values.state = EditionState.RefundActive
  values.registeredCount = 1n
  values.refundDeadline = 2140n
  values.entry.registeredAt = 1001n
  const previous = await discoverGnosisSeason(client, seasons[1].editionId)
  expect(previous.editionId).toBe(7)
  expect(previous.scoringEndsAt).toBe(4780)
  expect(values.config.rootDeadline).toBe(4900n)
  expect((await readSeasonPool(client, previous, account)).price).toBe(250000n)
  expect(
    (await readSeasonPool(client, previous, account)).wallet.canRefund
  ).toBe(true)
  expect(exitAction(await readSeasonPool(client, previous, account))).toEqual({
    type: "refund",
    label: "Claim refund",
    enabled: true,
  })
  values.entry.status = ParticipantStatus.Refunded
  expect(exitAction(await readSeasonPool(client, previous, account))).toBeNull()
  await expect(discoverGnosisSeason(client, 1)).rejects.toThrow(/Unknown/)
})

test("Gnosis waits for the configured edition and refuses an unrelated factory implementation", async () => {
  const { client, values } = fixture()
  values.editions = zeroAddress
  expect(await discoverGnosisSeason(client, currentSeason.editionId)).toBeNull()
  expect(client.getLogs).not.toHaveBeenCalled()
  values.editionImplementation = zeroAddress
  await expect(
    discoverGnosisSeason(client, currentSeason.editionId)
  ).rejects.toThrow(/contracts/)
})

test("polls reuse only verified deployment data across wallets", async () => {
  const { client, values } = fixture()
  const deployment = await discoverGnosisSeason(client, currentSeason.editionId)
  const reads = vi.spyOn(client, "readContract")
  const chain = vi.spyOn(client, "getChainId")
  const blocks = vi.spyOn(client, "getBlock")
  const poll = (address) => readSeasonPool(client, deployment, address, "poll")
  await poll()
  values.state = EditionState.Registering
  values.registeredCount = 1n
  values.entry.registeredAt = 1001n
  values.balanceOf = 99_000_000n
  expect(await poll(account)).toMatchObject({
    state: "Registering",
    count: 1,
    wallet: { account, balance: 99_000_000n, status: "Registered" },
  })
  expect(chain).toHaveBeenCalledTimes(1)
  expect(blocks).toHaveBeenCalledTimes(3) // creation once, latest twice
  const calls = (name) =>
    reads.mock.calls.filter(([args]) => args.functionName === name)
  expect(calls("editions")).toHaveLength(1)
  expect(calls("config")).toHaveLength(1)
  expect(calls("tiers")).toHaveLength(2)
  values.tiers[0].bps--
  await expect(poll(account)).rejects.toThrow(/prizes/)
  values.tiers[0].bps++
  await expect(
    readSeasonPool(
      client,
      { ...deployment, deploymentBlockHash: zeroHash },
      account,
      "poll"
    )
  ).rejects.toThrow(/chain has changed/)
  await poll(account)
  values.editions = zeroAddress
  const wallet = {
    account: { address: account },
    chain: gnosis,
    getChainId: () => Promise.resolve(gnosis.id),
    request: vi
      .fn()
      .mockResolvedValue({ hash, number: "0x1", transactions: [] }),
    writeContract: vi.fn(),
  }
  await expect(
    sendSeasonAction(client, wallet, deployment, account, { type: "cancel" })
  ).rejects.toThrow(/does not match/)
  expect(wallet.writeContract).not.toHaveBeenCalled()
  await expect(poll(account)).rejects.toThrow(/does not match/)
})

test("polls batch only phase-specific reads and handle transitions at the same block", async () => {
  const { client, values } = fixture()
  const deployment = await discoverGnosisSeason(client, currentSeason.editionId)
  const reads = vi.spyOn(client, "readContract")
  const gas = vi.spyOn(client, "getBalance")
  const poll = () => readSeasonPool(client, deployment, account, "poll")
  const common = [
    "state",
    "pool",
    "registeredCount",
    "tiers",
    "entry",
    "balanceOf",
  ]
  async function check(state, fields, needsGas) {
    values.state = state
    const transition = await poll()
    reads.mockClear()
    gas.mockClear()
    const steady = await poll()
    expect(steady).toEqual(transition)
    expect(steady.state).toBe(EditionState[state])
    const names = reads.mock.calls.map(([args]) => String(args.functionName))
    expect(names.sort()).toEqual([...common, ...fields].sort())
    expect(gas).toHaveBeenCalledTimes(needsGas ? 1 : 0)
    return steady
  }
  await check(EditionState.Scheduled, [], false)
  values.allowance = 1_000_000n
  const open = await check(
    EditionState.Registering,
    ["allowance", "cancelOpen"],
    true
  )
  expect(open.wallet.allowance).toBe(values.allowance)
  values.entry.registeredAt = 1001n
  await check(EditionState.RegistrationClosed, ["merkleRoot"], false)
  values.merkleRoot = hash
  values.disputeDeadline = 1800n
  const published = ["snapshotBalance", "merkleRoot", "disputeDeadline"]
  const review = await check(EditionState.DisputeWindow, published, false)
  expect(review.disputeDeadline).toBe(1800n)
  values.claimDeadline = 2400n
  const claims = await check(
    EditionState.ClaimsOpen,
    [...published, "totalClaimed", "claimDeadline"],
    true
  )
  expect(claims.claimDeadline).toBe(2400n)
  expect(claims.wallet.allowance).toBeUndefined()
  const ended = await check(
    EditionState.Ended,
    [...published, "totalClaimed", "claimDeadline", "refundDeadline"],
    false
  )
  expect(ended.wallet.claimsOpen).toBe(false)
  values.refundDeadline = 2600n
  const refunds = await check(
    EditionState.RefundActive,
    ["disputeDeadline", "refundDeadline"],
    true
  )
  expect(refunds.wallet.canRefund).toBe(true)
  expect(refunds.refundDeadline).toBe(2600n)
  for (const [args] of reads.mock.calls) expect(args.blockNumber).toBe(block)
})

test("deployment discovery stops polling only after verifying the finalized creation block", async () => {
  const { client, values } = fixture()
  const read = createGnosisDeploymentReader(client)
  const id = currentSeason.editionId
  values.editions = zeroAddress
  expect(await read(id)).toBeNull()
  values.editions = edition
  const deployment = await read(id)
  const blocks = vi.spyOn(client, "getBlock")
  expect(await read(id)).toEqual(deployment)
  expect(blocks.mock.calls).toEqual([
    [{ blockTag: "finalized" }],
    [{ blockNumber: block }],
  ])
  blocks.mockClear()
  expect(await read(id)).toEqual(deployment)
  expect(blocks).not.toHaveBeenCalled()
})

test("a missing finality tag still checks the creation hash and detects a reorg", async () => {
  const { client, values } = fixture()
  const read = createGnosisDeploymentReader(client)
  const id = currentSeason.editionId
  const deployment = await read(id)
  const blocks = vi
    .spyOn(client, "getBlock")
    .mockRejectedValueOnce(new Error("unsupported tag"))
  expect(await read(id)).toEqual(deployment)
  blocks.mockResolvedValueOnce({ number: block, hash: zeroHash })
  values.editions = zeroAddress
  expect(await read(id)).toBeNull()
})

test("Gnosis discovers the creation block, pins the token and gates scheduled entry", async () => {
  const { client, values } = fixture()
  const deployment = await discoverGnosisSeason(client, currentSeason.editionId)
  expect(deployment).toMatchObject({
    chainId: 100,
    edition,
    token: gnosisMock.token,
    deploymentBlockHash: hash,
    scoringEndsAt: 1540,
  })
  expect(client.getLogs).toHaveBeenCalledWith(
    expect.objectContaining({
      address: gnosisMock.factory,
      args: {
        editionId: currentSeason.editionId,
        edition,
        asset: gnosisMock.token,
      },
    })
  )
  for (const override of [
    { token: account },
    { factory: account },
    { chainId: 31337 },
    { editionId: 1 },
  ]) {
    expect(
      gnosisDeployment.safeParse({ ...deployment, ...override }).success
    ).toBe(false)
  }
  expect(
    (await readSeasonPool(client, deployment, account)).wallet.canEnter
  ).toBe(false)
  values.state = EditionState.Registering
  expect(
    (await readSeasonPool(client, deployment, account)).wallet.canEnter
  ).toBe(true)
  const wallet = {
    account: { address: account },
    chain: gnosis,
    getChainId: () => Promise.resolve(1),
    writeContract: vi.fn(),
  }
  await expect(
    sendSeasonAction(client, wallet, deployment, account, { type: "approve" })
  ).rejects.toThrow(/Gnosis/)
  expect(wallet.writeContract).not.toHaveBeenCalled()
  values.config.ticketPrice *= 2n
  await expect(readSeasonPool(client, deployment, account)).rejects.toThrow(
    /fees/
  )
})

test("only attach proofs for the same Gnosis edition and snapshot", async () => {
  const { client } = fixture()
  const deployment = await discoverGnosisSeason(client, currentSeason.editionId)
  const identity = {
    chainId: 100,
    editionId: currentSeason.editionId,
    edition,
    deploymentBlockHash: hash,
    snapshotBlockHash: hash,
  }
  const leaderboard = {
    ...identity,
    snapshotBlock: Number(block),
    poolRaw: "1",
    rows: [{ account, score: 10, rank: 1, prizeRaw: "1" }],
  }
  const results = {
    ...identity,
    root: hash,
    proofs: { [account]: { rank: 1, prize: "1", proof: [] } },
  }
  expect(withResults(deployment, { leaderboard, results }).results).toEqual(
    results
  )
  expect(
    withResults(deployment, {
      leaderboard: { ...leaderboard, chainId: 31337 },
      results,
    }).leaderboard
  ).toBeUndefined()
  for (const override of [
    { chainId: 31337 },
    { snapshotBlockHash: zeroHash },
    { edition: account },
  ]) {
    expect(
      withResults(deployment, {
        leaderboard,
        results: { ...results, ...override },
      }).results
    ).toBeUndefined()
  }
})
