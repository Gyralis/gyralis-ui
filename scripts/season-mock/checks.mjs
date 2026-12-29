import assert from "node:assert/strict"
import { formatUnits, zeroAddress } from "viem"

import { seasonSettings, seedSeason, usdc } from "./season.mjs"

const registered = 0
const refunded = 2
const cancelled = 3
const registrationClosed = 1
const refundActive = 4

async function checkSeason(client, artifacts, settings) {
  const { manifest, pool, register, balance, checkPool, readPool, writePool } =
    await seedSeason(client, artifacts, settings)
  const { player, entrants, tiers, startsAt, registrationClosesAt, operator } =
    manifest
  const [early, withdrawn] = entrants
  const active = new Set(entrants)

  async function advance(timestamp) {
    await client.setNextBlockTimestamp({ timestamp: BigInt(timestamp) })
    await client.mine({ blocks: 1 })
  }

  async function checkWallet(account, status) {
    const entry = await readPool("entry", account)
    assert.ok(entry.registeredAt > 0n)
    assert.equal(entry.status, status)
    assert.equal(
      await balance(account),
      (status === registered ? 99n : 100n) * usdc
    )
  }

  async function checkPrizes() {
    const total = await checkPool(active.size)
    const prizes = []
    for (const { winners, bps } of tiers) {
      for (let i = 0; i < winners; i++) {
        const prize = await readPool("prizeOf", BigInt(prizes.length + 1))
        assert.equal(prize, (total * BigInt(bps)) / 10_000n)
        prizes.push(formatUnits(prize, 6))
      }
    }
    assert.equal(await readPool("prizeOf", BigInt(prizes.length + 1)), 0n)
    return prizes.join(" / ")
  }

  const simulate = (account, functionName, ...args) =>
    client.simulateContract({ ...pool, account, functionName, args })

  await register(player)
  active.add(player)
  const fullPrizes = await checkPrizes()
  await assert.rejects(
    simulate(player, "register", zeroAddress),
    /AlreadyRegistered/
  )
  for (const account of [player, early, withdrawn]) {
    await checkWallet(account, registered)
    await writePool(account, "cancelRegistration")
    active.delete(account)
    await checkWallet(account, cancelled)
    await checkPool(active.size)
  }
  await assert.rejects(
    simulate(withdrawn, "cancelRegistration"),
    /NotRegistered/
  )
  await register(early)
  active.add(early)
  await checkWallet(early, registered)
  await checkPool(active.size)

  await advance(startsAt)
  assert.equal(await readPool("cancelOpen"), false)
  await assert.rejects(
    simulate(early, "cancelRegistration"),
    /CancelNotAllowed/
  )
  await register(player)
  active.add(player)
  await checkWallet(player, registered)
  assert.ok((await readPool("entry", player)).registeredAt >= BigInt(startsAt))
  // The operator can still revise the table during late entry.
  const replacement = [{ winners: 2, bps: 5000 }]
  await simulate(operator, "setTiers", replacement)
  await advance(registrationClosesAt)
  await checkWallet(withdrawn, cancelled)
  await checkPool(active.size)
  await assert.rejects(
    simulate(withdrawn, "register", zeroAddress),
    /WrongState/
  )
  await assert.rejects(
    simulate(operator, "setTiers", replacement),
    /WrongState/
  )

  const label = `Sponsor ${manifest.sponsorshipUsdc} mUSDC · ${
    entrants.length + 1
  } entered · 3 cancelled · 2 rejoined`
  if (active.size < (await readPool("config")).minParticipants) {
    assert.equal(await readPool("state"), refundActive)
    for (const account of active) {
      await writePool(account, "refund", account)
      await checkWallet(account, refunded)
    }
    assert.equal(await balance(manifest.edition), 0n)
    console.log(`${label} · below minimum, all ${active.size} refunded`)
    return
  }
  assert.equal(await readPool("state"), registrationClosed)
  console.log(
    `${label} · prizes ${fullPrizes} → ${await checkPrizes()} mUSDC at close`
  )
}

export async function runChecks(client, artifacts, customSettings) {
  if (customSettings) return checkSeason(client, artifacts, customSettings)
  for (const settings of [
    seasonSettings(),
    seasonSettings({ sponsor: "0" }),
    seasonSettings({ sponsor: "0", prizes: "1:10000" }),
    seasonSettings({ sponsor: "0", prizes: "1:5000,2:2500" }),
    { ...seasonSettings({ sponsor: "0", prizes: "5:2000" }), seedCount: 4 },
  ]) {
    await checkSeason(client, artifacts, settings)
  }
}
