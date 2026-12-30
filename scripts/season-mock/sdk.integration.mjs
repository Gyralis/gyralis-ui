import { createWalletClient, http, zeroHash } from "viem"
import { anvil } from "viem/chains"
import { expect, onTestFinished, test, vi } from "vitest"
import { createConfig } from "wagmi"
import { connect, disconnect, getWalletClient } from "wagmi/actions"
import { mock } from "wagmi/connectors"

import {
  readSeasonPool,
  sendSeasonAction,
  watchSeasonPool,
} from "@/lib/season-pool/client"
import { localDeployment } from "@/lib/season-pool/deployment"
import {
  entryStep,
  exitAction,
  remainingTime,
  seasonCancellation,
} from "@/lib/season-pool/entry"
import { GET } from "@/app/api/seasons/local/route"

import { withAnvil } from "./anvil.mjs"
import { loadArtifacts } from "./artifacts.mjs"
import { seasonSettings, seedSeason, usdc } from "./season.mjs"

test("the deployment endpoint stays off outside local development", async () => {
  const response = await GET(new Request("http://localhost/api/seasons/local"))
  expect(response.status).toBe(404)
})

test("SDK reads, wallet actions and edition events on an unsponsored Season", async () => {
  const artifacts = await loadArtifacts()
  await withAnvil({}, async (client, rpcUrl) => {
    const settings = seasonSettings({ sponsor: "0", prizes: "1:5000,2:2500" })
    const { manifest, checkPool } = await seedSeason(
      client,
      artifacts,
      settings
    )
    const { player, edition, entrants } = manifest
    // The browser only accepts the interactive URL. Inject isolated transports here.
    const deployment = localDeployment.parse({
      ...manifest,
      rpcUrl: anvil.rpcUrls.default.http[0],
    })
    expect(deployment).not.toHaveProperty("entrants")
    expect(
      localDeployment.safeParse({
        ...deployment,
        rpcUrl: "https://example.com",
      }).success
    ).toBe(false)
    // Wagmi's mock connector reads the URL from the chain itself.
    const config = createConfig({
      chains: [{ ...anvil, rpcUrls: { default: { http: [rpcUrl] } } }],
      connectors: [mock({ accounts: [player] })],
      transports: { [anvil.id]: http(rpcUrl) },
      storage: null,
    })
    await connect(config, { connector: config.connectors[0] })
    onTestFinished(() => disconnect(config))
    const wallet = await getWalletClient(config, { chainId: anvil.id })
    const read = () => readSeasonPool(client, deployment, player)
    const send = (type) =>
      sendSeasonAction(client, wallet, deployment, player, { type })
    const publicPool = await readSeasonPool(client, deployment)
    expect(entryStep(publicPool)).toBe("connect")
    expect(publicPool).toMatchObject({
      wallet: null,
      count: 19,
      pool: 19n * usdc,
      price: usdc,
      tiers: settings.tiers,
      state: "Registering",
      root: zeroHash,
    })
    const initial = await read()
    expect(entryStep(initial)).toBe("approve")
    expect(
      entryStep({ ...initial, wallet: { ...initial.wallet, gasBalance: 0n } })
    ).toBe("gas")
    expect(
      entryStep({ ...initial, wallet: { ...initial.wallet, balance: 0n } })
    ).toBe("funds")
    expect(initial.wallet).toMatchObject({
      status: "Unregistered",
      canEnter: true,
      canCancel: false,
      allowance: 0n,
      balance: 100n * usdc,
    })
    await expect(
      sendSeasonAction(client, wallet, deployment, entrants[0], {
        type: "cancel",
      })
    ).rejects.toThrow(/selected wallet/)
    await expect(
      sendSeasonAction(
        client,
        wallet,
        { ...deployment, deploymentBlockHash: zeroHash },
        player,
        { type: "approve" }
      )
    ).rejects.toThrow(/different local chain/)
    await expect(send("register")).rejects.toThrow(/Approve/)
    await expect(send("refund")).rejects.toThrow(/unavailable/)
    await expect(send("claim")).rejects.toThrow(/unavailable/)

    const refresh = vi.fn()
    const unwatch = watchSeasonPool(client, edition, refresh)
    try {
      await send("approve")
      expect((await read()).wallet.allowance).toBe(usdc)
      expect(entryStep(await read())).toBe("register")
      const nonce = await client.getTransactionCount({ address: player })
      const receipt = await send("join")
      expect(await client.getTransactionCount({ address: player })).toBe(
        nonce + 1
      )
      await vi.waitFor(() => expect(refresh).toHaveBeenCalled(), {
        timeout: 5000,
      })
      expect(refresh).toHaveBeenCalledWith(receipt.blockNumber)
      expect((await read()).blockNumber).toBeGreaterThanOrEqual(
        receipt.blockNumber
      )
      expect(await read()).toMatchObject({
        count: 20,
        pool: 20n * usdc,
        wallet: {
          status: "Registered",
          balance: 99n * usdc,
          canCancel: true,
          canEnter: false,
        },
      })
      expect(entryStep(await read())).toBe("cancel")
      expect(exitAction(await read())).toEqual({
        type: "cancel",
        label: "Cancel registration",
        enabled: true,
      })
      await expect(send("register")).rejects.toThrow(/unavailable/)
      await send("cancel")
      expect(exitAction(await read())).toBeNull()
      await checkPool(19)
      expect((await read()).wallet).toMatchObject({
        status: "Cancelled",
        canEnter: true,
        balance: 100n * usdc,
      })
    } finally {
      unwatch()
    }

    // The player can enter again after the cancellation cutoff.
    await client.setNextBlockTimestamp({ timestamp: BigInt(manifest.startsAt) })
    await client.mine({ blocks: 1 })
    const late = await read()
    expect(remainingTime(late.config.cancelDeadline, late.timestamp)).toBe(
      "00:00"
    )
    expect(
      remainingTime(late.config.registrationClosesAt, late.timestamp)
    ).toBe("01:00")
    expect(entryStep(late)).toBe("approve")
    const nonce = await client.getTransactionCount({ address: player })
    await send("join")
    expect(await client.getTransactionCount({ address: player })).toBe(
      nonce + 2
    )
    expect(entryStep(await read())).toBe("locked")
    expect(exitAction(await read())).toMatchObject({
      type: "cancel",
      enabled: false,
    })
    await expect(send("cancel")).rejects.toThrow(/unavailable/)
    await checkPool(20)

    const small = await seedSeason(client, artifacts, {
      ...settings,
      seedCount: 1,
    })
    const remaining = small.manifest.entrants[0]
    const entrant = createWalletClient({
      chain: anvil,
      account: remaining,
      transport: http(rpcUrl),
    })
    await client.setNextBlockTimestamp({
      timestamp: BigInt(small.manifest.registrationClosesAt),
    })
    await client.mine({ blocks: 1 })
    expect((await read()).state).toBe("RegistrationClosed")
    expect(
      entryStep(await readSeasonPool(client, small.manifest, player))
    ).toBe("closed")
    await expect(send("approve")).rejects.toThrow(/unavailable/)
    const unregistered = await readSeasonPool(client, small.manifest, player)
    expect(seasonCancellation(unregistered).message).toContain(
      "Switch to the wallet that paid the entry fee."
    )
    expect(exitAction(unregistered)).toBeNull()
    const eligible = await readSeasonPool(client, small.manifest, remaining)
    expect(exitAction(eligible)).toEqual({
      type: "refund",
      label: "Claim refund",
      enabled: true,
    })
    await sendSeasonAction(client, entrant, small.manifest, remaining, {
      type: "refund",
    })
    const refunded = await readSeasonPool(client, small.manifest, remaining)
    expect(seasonCancellation(refunded).message).toBe("Your refund was paid.")
    expect(exitAction(refunded)).toBeNull()
    expect(
      (await readSeasonPool(client, small.manifest, remaining)).wallet
    ).toMatchObject({
      status: "Refunded",
      balance: 100n * usdc,
      canRefund: false,
    })
  })
})
