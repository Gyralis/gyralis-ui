import assert from "node:assert/strict"
import {
  formatUnits,
  getAddress,
  parseEther,
  parseUnits,
  zeroAddress,
} from "viem"

import { sdkVersion } from "./artifacts.mjs"

export const usdc = 1_000_000n
const initialBalance = 100n * usdc
const minParticipants = 5
const registering = 0

// Same winners:bps-per-winner syntax as the SDK's prizes option.
export function seasonSettings({
  sponsor = "80",
  prizes = "1:4000,1:2500,1:1500,1:1200,1:800",
} = {}) {
  if (
    !/^\d+(\.\d{1,6})?$/.test(sponsor) ||
    parseUnits(sponsor, 6) > initialBalance
  ) {
    throw new Error(
      "--sponsor must be 0–100 mUSDC with at most six decimal places (operator balance is 100)."
    )
  }
  const tiers = prizes.split(",").map((spec) => {
    const pair = spec.trim().match(/^(\d+):(\d+)$/)
    if (!pair || !Number(pair[1]) || !Number(pair[2])) {
      throw new Error(
        "--prizes requires positive winners:bps pairs, e.g. 1:5000,2:2500."
      )
    }
    return { winners: Number(pair[1]), bps: Number(pair[2]) }
  })
  if (tiers.reduce((sum, t) => sum + t.winners, 0) > minParticipants) {
    throw new Error(
      `Initial prize ranks cannot exceed minParticipants (${minParticipants}).`
    )
  }
  if (tiers.reduce((sum, t) => sum + t.winners * t.bps, 0) > 10_000) {
    throw new Error("Total prize shares cannot exceed 10,000 basis points.")
  }
  return { sponsorship: parseUnits(sponsor, 6), tiers }
}

export async function seedSeason(
  client,
  artifacts,
  {
    player: playerAddress,
    sponsorship,
    tiers,
    seedCount = 19,
    registrationMinutes = 2,
    cancelAfter = registrationMinutes * 30,
    scoringSeconds = 120,
    publicationSeconds = 3600,
    disputeWindow = 3600,
    claimWindow = 7 * 86400,
  }
) {
  const accounts = await client.getAddresses()
  const [defaultPlayer, operator, guardian, treasury, ...bots] = accounts
  const entrants = bots.slice(0, seedCount)
  assert.equal(entrants.length, seedCount)
  const player = playerAddress ? getAddress(playerAddress) : defaultPlayer
  if ([zeroAddress, ...accounts.slice(1)].includes(player)) {
    throw new Error(
      "Choose a nonzero player address outside the reserved Anvil accounts 1–22."
    )
  }
  if (player !== defaultPlayer) {
    await client.setBalance({ address: player, value: parseEther("10") })
  }

  async function confirm(hash) {
    const receipt = await client.waitForTransactionReceipt({
      hash,
      timeout: 10_000,
    })
    assert.equal(receipt.status, "success", `Transaction reverted: ${hash}`)
    return receipt
  }
  async function deploy(artifact, args = []) {
    const hash = await client.deployContract({
      ...artifact,
      args,
      account: operator,
    })
    const { contractAddress } = await confirm(hash)
    assert.ok(contractAddress)
    return contractAddress
  }
  const token = await deploy(artifacts.token, [
    [operator, player, ...entrants],
    initialBalance,
  ])
  const implementation = await deploy(artifacts.edition)
  const factory = await deploy(artifacts.factory, [operator, implementation])
  const factoryContract = { address: factory, abi: artifacts.factory.abi }
  const tokenContract = { address: token, abi: artifacts.token.abi }
  const read = (contract, functionName, ...args) =>
    client.readContract({ ...contract, functionName, args })
  async function write(account, contract, functionName, ...args) {
    const hash = await client.writeContract({
      account,
      ...contract,
      functionName,
      args,
    })
    return confirm(hash)
  }

  const now = Number((await client.getBlock()).timestamp)
  const startsAt = now + cancelAfter
  const registrationClosesAt = now + registrationMinutes * 60
  // Scoring ends off-chain. The edition only enforces the publication deadline.
  const scoringEndsAt = registrationClosesAt + scoringSeconds
  const rootDeadline = scoringEndsAt + publicationSeconds
  const config = {
    asset: token,
    editionId: 1,
    ticketPrice: usdc,
    minParticipants,
    registrationOpensAt: BigInt(now),
    startsAt: BigInt(startsAt),
    cancelDeadline: BigInt(startsAt),
    registrationClosesAt: BigInt(registrationClosesAt),
    rootDeadline: BigInt(rootDeadline),
    disputeWindow,
    claimWindow,
    operator,
    guardian,
    treasury,
    streakRegistry: zeroAddress,
    cancelFeeBps: 0,
    protocolFeeBps: 0,
    bountyPrice: 0n,
  }
  const created = await write(
    operator,
    factoryContract,
    "createEdition",
    config,
    tiers
  )
  const edition = await read(factoryContract, "editions", config.editionId)
  assert.equal(await read(factoryContract, "isEdition", edition), true)
  const pool = { address: edition, abi: artifacts.edition.abi }
  assert.deepEqual(await read(pool, "tiers"), tiers)
  if (sponsorship > 0n) {
    await write(operator, tokenContract, "approve", edition, sponsorship)
    await write(operator, pool, "sponsor", sponsorship)
  }
  const balance = (account) => read(tokenContract, "balanceOf", account)
  assert.equal(await balance(operator), initialBalance - sponsorship)

  async function register(account) {
    await write(account, tokenContract, "approve", edition, usdc)
    await write(account, pool, "register", zeroAddress)
  }
  for (const account of entrants) await register(account)

  async function checkPool(count) {
    const total = sponsorship + BigInt(count) * usdc
    assert.equal(await read(pool, "registeredCount"), count)
    assert.equal(await read(pool, "pool"), total)
    assert.equal(await balance(edition), total)
    return total
  }
  const seededPool = await checkPool(entrants.length)
  assert.equal(await read(pool, "state"), registering)
  assert.equal(await read(pool, "cancelOpen"), true)
  assert.equal((await read(pool, "entry", player)).registeredAt, 0n)
  assert.equal(await balance(player), initialBalance)
  assert.ok((await client.getBalance({ address: player })) > 0n)

  return {
    manifest: {
      chainId: client.chain.id,
      sdkVersion,
      token,
      implementation,
      factory,
      edition,
      editionId: config.editionId,
      deploymentBlock: Number(created.blockNumber),
      deploymentBlockHash: created.blockHash,
      operator,
      guardian,
      treasury,
      player,
      entrants,
      sponsorshipUsdc: formatUnits(sponsorship, 6),
      seededPoolUsdc: formatUnits(seededPool, 6),
      tiers,
      startsAt,
      registrationClosesAt,
      scoringEndsAt,
      rootDeadline,
    },
    pool,
    balance,
    register,
    checkPool,
    readPool: (name, ...args) => read(pool, name, ...args),
    writePool: (account, name, ...args) => write(account, pool, name, ...args),
  }
}
