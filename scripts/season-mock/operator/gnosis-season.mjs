import assert from "node:assert/strict"
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import {
  createPublicClient,
  encodeFunctionData,
  erc20Abi,
  formatEther,
  formatUnits,
  getAddress,
  http,
  isAddressEqual,
  keccak256,
  parseEther,
  zeroAddress,
  zeroHash,
} from "viem"
import { gnosis } from "viem/chains"

import {
  currentSeason,
  gnosisMock,
  seasonTimeline,
} from "../../../config/gnosis-season.mjs"
import { loadSdk, output } from "../artifacts.mjs"
import { gnosisConfig, scoreEdition } from "../gnosis-config.mjs"
import { gnosisSigner } from "./gnosis-signer.mjs"

const {
  editionId,
  tiers: gnosisTiers,
  minParticipants,
  ticketPrice,
} = currentSeason
const file = (name) => join(output, `gnosis-${editionId}-${name}.json`)
const read = (name) => JSON.parse(readFileSync(file(name), "utf8"))
const json = (obj) =>
  JSON.stringify(obj, (_, x) => (typeof x === "bigint" ? x.toString() : x), 2) +
  "\n"
function save(name, obj) {
  const temp = file(name) + "." + process.pid + ".tmp"
  writeFileSync(temp, json(obj))
  renameSync(temp, file(name))
}
const client = createPublicClient({
  chain: gnosis,
  transport: http(gnosis.rpcUrls.default.http[0], {
    batch: { batchSize: 10 },
    retryCount: 1,
    timeout: 5000,
  }),
  cacheTime: 0,
  pollingInterval: 1500,
})
const pools = JSON.parse(
  readFileSync(join(output, "gnosis-mock-pools.json"), "utf8")
)
const { factory, owner, token, implementation } = pools
const players = JSON.parse(readFileSync(file("players"), "utf8")).map(
  (address) => getAddress(address)
)
const mode = process.argv[2]
const fundLater = mode === "--create-only" && process.argv[3] === "--fund-later"
const clock = (timestamp) => new Date(Number(timestamp) * 1000).toISOString()
const limit = parseEther("0.000001")

// Only the two operator calls below are signed. No user keys or test RPC actions.
async function send(name, call, signer) {
  const path = file(name + "-transaction")
  const data = encodeFunctionData(call)
  let hash
  if (existsSync(path)) {
    hash = read(name + "-transaction").hash
  } else {
    const [gasEstimate, fees, nonce, latest, balance] = await Promise.all([
      client.estimateGas({ account: owner, to: call.address, data }),
      client.estimateFeesPerGas({ type: "eip1559" }),
      client.getTransactionCount({ address: owner, blockTag: "pending" }),
      client.getTransactionCount({ address: owner }),
      client.getBalance({ address: owner }),
    ])
    const gas = (gasEstimate * 120n) / 100n
    assert.equal(nonce, latest, "Operator has pending transactions.")
    assert(
      gas * fees.maxFeePerGas <= limit && gas * fees.maxFeePerGas <= balance,
      "Gas cost exceeds operator budget."
    )
    const serializedTransaction = await signer.signTransaction({
      chainId: gnosis.id,
      type: "eip1559",
      nonce,
      to: call.address,
      data,
      value: 0n,
      gas,
      ...fees,
    })
    hash = keccak256(serializedTransaction)
    writeFileSync(path, json({ hash, to: call.address, nonce }), { flag: "wx" })
    console.log("Submitting", name, hash)
    assert.equal(
      await client.sendRawTransaction({ serializedTransaction }),
      hash
    )
  }
  const receipt = await client.waitForTransactionReceipt({
    hash,
    timeout: 45000,
  })
  assert.equal(receipt.transactionHash, hash)
  assert.equal(receipt.status, "success")
  const tx = await client.getTransaction({ hash })
  assert(
    tx.chainId === gnosis.id &&
      isAddressEqual(tx.from, owner) &&
      isAddressEqual(tx.to, call.address) &&
      tx.value === 0n &&
      tx.input === data
  )
  save(name + "-receipt", receipt)
  return receipt
}

async function main() {
  assert(
    ["--check", "--launch", "--create-only", "--resume"].includes(mode) &&
      process.argv.length === (fundLater ? 4 : 3),
    "Expected --check, --launch, --create-only [--fund-later] or --resume"
  )
  assert.equal(await client.getChainId(), gnosis.id)
  assert.equal(pools.chainId, gnosis.id)
  assert(isAddressEqual(factory, gnosisMock.factory))
  assert(isAddressEqual(token, gnosisMock.token))
  assert(isAddressEqual(implementation, gnosisMock.implementation))
  assert(
    players.length >= minParticipants &&
      new Set(players).size === players.length &&
      !players.includes(zeroAddress)
  )
  const { sdk, merkle } = await loadSdk()
  const abis = JSON.parse(
    readFileSync(join(output, "package/dist/abis.json"), "utf8")
  )
  const factoryContract = { address: factory, abi: abis.PrizePoolFactory }
  const get = (functionName, ...args) =>
    client.readContract({ ...factoryContract, functionName, args })
  const [controller, linked, current, balance] = await Promise.all([
    get("owner"),
    get("editionImplementation"),
    get("editions", editionId),
    client.getBalance({ address: owner }),
  ])
  assert(
    isAddressEqual(controller, owner) && isAddressEqual(linked, implementation),
    "Wrong factory"
  )
  let opensAt
  if (mode === "--resume") {
    assert(
      existsSync(file("season-create-transaction")),
      "No prior Season to resume"
    )
    opensAt = BigInt(read("season-plan").opensAt)
  } else {
    assert.equal(
      current,
      zeroAddress,
      `Edition ${editionId} already exists. Use --resume.`
    )
    assert(
      !existsSync(file("season-create-transaction")),
      "Earlier launch recorded. Use --resume."
    )
    let ready = true
    for (const address of players) {
      const [tokens, gas] = await Promise.all([
        client.readContract({
          address: token,
          abi: erc20Abi,
          functionName: "balanceOf",
          args: [address],
        }),
        client.getBalance({ address }),
      ])
      console.log(
        address,
        formatUnits(tokens, gnosisMock.decimals),
        "mUSDC",
        formatEther(gas),
        "xDAI"
      )
      if (tokens < ticketPrice || gas === 0n) ready = false
    }
    if (!ready) {
      const message = `Each player needs ${formatUnits(
        ticketPrice,
        gnosisMock.decimals
      )} mUSDC and xDAI.`
      assert(fundLater, message)
      console.warn(message, "Fund players before they register.")
    }
    assert(balance >= 2n * limit, "Insufficient operator gas reserve")
    opensAt = (await client.getBlock()).timestamp
  }
  const config = gnosisConfig(pools, opensAt)
  const { scoringEndsAt } = seasonTimeline(opensAt, currentSeason)
  const create = {
    ...factoryContract,
    functionName: "createEdition",
    args: [config, gnosisTiers],
  }
  if (mode === "--check") {
    const [{ result }, gas] = await Promise.all([
      client.simulateContract({ ...create, account: owner }),
      client.estimateContractGas({ ...create, account: owner }),
    ])
    console.log("Simulation only", {
      edition: result,
      gas,
      operatorXdai: formatEther(balance),
      scoringEndsAt,
      config,
      tiers: gnosisTiers,
    })
    return
  }
  const signer = gnosisSigner()
  assert(isAddressEqual(signer.address, owner), "Unexpected operator")
  if (mode === "--launch" || mode === "--create-only")
    writeFileSync(
      file("season-plan"),
      json({
        opensAt,
        players,
        scoringEndsAt,
        manual: mode === "--create-only",
      }),
      {
        flag: "wx",
      }
    )
  const plan = read("season-plan")
  assert.deepEqual(plan.players, players)
  // Earlier rehearsals always scored at registration close.
  assert.equal(
    BigInt(plan.scoringEndsAt ?? config.registrationClosesAt),
    scoringEndsAt,
    "Scoring cutoff changed since launch"
  )
  const receipt = await send("season-create", create, signer)
  const edition = await get("editions", editionId)
  assert(edition !== zeroAddress && (await get("isEdition", edition)))
  const contract = { address: edition, abi: abis.PrizePoolEdition }
  const [actual, tiers] = await Promise.all(
    ["config", "tiers"].map((functionName) =>
      client.readContract({ ...contract, functionName })
    )
  )
  assert.deepEqual(actual, config)
  assert.deepEqual(tiers, gnosisTiers)
  const manifest = {
    ...pools,
    edition,
    editionId,
    operator: owner,
    player: players[0],
    entrants: players.slice(1),
    deploymentBlock: Number(receipt.blockNumber),
    deploymentBlockHash: receipt.blockHash,
    startsAt: Number(config.startsAt),
    registrationClosesAt: Number(config.registrationClosesAt),
    scoringEndsAt: Number(scoringEndsAt),
    rootDeadline: Number(config.rootDeadline),
  }
  save("deployment", manifest)
  console.log(
    "Edition",
    edition,
    "creation",
    receipt.transactionHash,
    "cancel until",
    clock(config.startsAt),
    "register until",
    clock(config.registrationClosesAt),
    "score until",
    clock(scoringEndsAt),
    "publish until",
    clock(config.rootDeadline)
  )
  // Resuming a manual launch may recover the receipt, never score or publish.
  if (mode === "--create-only" || plan.manual) {
    console.log("Manual settlement. No scoring or publication scheduled.")
    return
  }
  const pool = new sdk.PrizePoolEditionClient({
    address: edition,
    publicClient: client,
  })
  let lastCount
  for (;;) {
    const [block, count] = await Promise.all([
      client.getBlock(),
      pool.registeredCount(),
    ])
    if (count !== lastCount)
      console.log(clock(block.timestamp), "registered", count)
    lastCount = count
    if (block.timestamp >= scoringEndsAt) break
    if (
      block.timestamp >= config.registrationClosesAt &&
      (count < BigInt(minParticipants) ||
        (await pool.merkleRoot()) !== zeroHash)
    )
      break
    await delay(3000)
  }
  const state = await pool.state()
  if (
    state === sdk.EditionState.RefundActive ||
    state === sdk.EditionState.Ended
  ) {
    console.log(
      "No publication",
      sdk.EditionState[state],
      "refund deadline",
      await pool.refundDeadline()
    )
    return
  }
  if ((await pool.merkleRoot()) === zeroHash) {
    const { board, results } = await scoreEdition(client, manifest, sdk, merkle)
    save("leaderboard", board)
    save("merkle", results)
    console.table(board.rows)
    const canonical = await client.getBlock({
      blockNumber: BigInt(board.snapshotBlock),
    })
    assert.equal(canonical.hash, board.snapshotBlockHash)
    const publication = await send(
      "season-publish",
      {
        ...contract,
        functionName: "publishRoot",
        args: [results.root, zeroHash],
      },
      signer
    )
    console.log("Root published", publication.transactionHash)
  }
  const results = read("merkle")
  assert.equal(results.edition, edition)
  assert.equal(await pool.merkleRoot(), results.root)
  console.log(
    "Root",
    results.root,
    "claims after",
    clock(await pool.disputeDeadline()),
    "claim until",
    clock(await pool.claimDeadline())
  )
}
main().catch((error) => {
  console.error(error.shortMessage ?? error.message)
  process.exitCode = 1
})
