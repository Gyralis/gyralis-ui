// Gnosis mock only. Deploy the locked implementation and its factory, never a Season.
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import {
  createPublicClient,
  encodeDeployData,
  formatEther,
  getContractAddress,
  http,
  isAddressEqual,
  keccak256,
  padHex,
  parseEther,
} from "viem"
import { gnosis } from "viem/chains"

import { output } from "../artifacts.mjs"
import { gnosisSigner } from "./gnosis-signer.mjs"

const client = createPublicClient({
  chain: gnosis,
  transport: http("https://rpc.gnosischain.com", { retryCount: 1 }),
  cacheTime: 0,
})
const read = (path) => JSON.parse(readFileSync(path, "utf8"))
const save = (path, obj, options) =>
  writeFileSync(path, JSON.stringify(obj, null, 2) + "\n", options)
const token = read(join(output, "gnosis-token-transaction.json"))
const owner = token.from
const mode = process.argv[2]
const builds = {
  PrizePoolEdition:
    "0x16afec72145df956290f943160c46855d1f1f6529028949ce7be22118dfe7335",
  PrizePoolFactory:
    "0x62d4aa5bc6c238e0951bbc13396a9a835998315a917567b2e6d33e982385add1",
}
function check(ok, message) {
  if (!ok) throw new Error(message)
}

function artifact(name) {
  const a = read(
    join(output, "fast-test-only", "out-pp", name + ".sol", name + ".json")
  )
  check(
    keccak256(a.bytecode.object) === builds[name],
    "Unexpected build for " + name
  )
  return a
}

function runtime(a, implementation) {
  // The factory embeds its one immutable, editionImplementation, in its code.
  let code = a.deployedBytecode.object
  for (const { start, length } of Object.values(
    a.deployedBytecode.immutableReferences ?? {}
  ).flat()) {
    check(implementation && length === 32, "Unexpected immutable field")
    const offset = 2 + start * 2
    code =
      code.slice(0, offset) +
      padHex(implementation, { size: length }).slice(2) +
      code.slice(offset + length * 2)
  }
  return code.toLowerCase()
}

async function deploy(name, a, nonce, implementation) {
  const args = implementation ? [owner, implementation] : []
  const data = encodeDeployData({
    abi: a.abi,
    bytecode: a.bytecode.object,
    args,
  })
  const address = getContractAddress({ from: owner, nonce: BigInt(nonce) })
  const prefix = join(output, "gnosis-" + name)
  const intent = prefix + "-transaction.json"
  const file = prefix + "-receipt.json"
  let hash
  if (existsSync(intent)) {
    hash = read(intent).hash
  } else {
    check(
      mode === "--broadcast" && !existsSync(file),
      "Missing deployment record for " + name
    )
    const signer = gnosisSigner()
    check(isAddressEqual(signer.address, owner), "Deployer changed")
    const [latest, pending, balance, estimate, fees, existing] =
      await Promise.all([
        client.getTransactionCount({ address: owner }),
        client.getTransactionCount({ address: owner, blockTag: "pending" }),
        client.getBalance({ address: owner }),
        client.estimateGas({ account: owner, data }),
        client.estimateFeesPerGas({ type: "eip1559" }),
        client.getCode({ address }),
      ])
    check(
      latest === nonce && pending === nonce && !existing,
      "Unexpected nonce or existing contract. Check prior transactions."
    )
    const gas = (estimate * 120n) / 100n
    const ceiling = gas * fees.maxFeePerGas
    console.log(name, address, "max gas cost in xDAI", formatEther(ceiling))
    check(
      ceiling <= balance && ceiling <= parseEther("0.000001"),
      "Gas cost exceeds available balance or deployment budget"
    )
    const serializedTransaction = await signer.signTransaction({
      chainId: 100,
      type: "eip1559",
      nonce,
      gas,
      ...fees,
      value: 0n,
      data,
    })
    hash = keccak256(serializedTransaction)
    // An interrupted run resumes receipt checks without signing another creation.
    save(
      intent,
      { hash, from: owner, contract: address, nonce },
      { flag: "wx" }
    )
    console.log("Submitting", name, hash)
    check(
      (await client.sendRawTransaction({ serializedTransaction })) === hash,
      "Unexpected transaction hash"
    )
  }
  const receipt = await client.waitForTransactionReceipt({
    hash,
    confirmations: 2,
    timeout: 120_000,
  })
  check(receipt.transactionHash === hash, "Deployment was replaced")
  const [raw, tx, code] = await Promise.all([
    client.request({ method: "eth_getTransactionReceipt", params: [hash] }),
    client.getTransaction({ hash }),
    client.getCode({ address }),
  ])
  check(raw?.blockHash === receipt.blockHash, "Receipt block changed")
  save(file, raw)
  check(
    receipt.status === "success" &&
      receipt.contractAddress &&
      isAddressEqual(receipt.contractAddress, address) &&
      tx.chainId === 100 &&
      isAddressEqual(tx.from, owner) &&
      tx.nonce === nonce &&
      tx.to === null &&
      tx.value === 0n &&
      tx.input === data,
    "Deployment verification failed for " + name
  )
  check(
    code?.toLowerCase() === runtime(a, implementation),
    "Runtime mismatch for " + name
  )
  console.log(name, {
    hash,
    address,
    block: receipt.blockNumber,
    gasUsed: receipt.gasUsed,
    feeXdai: formatEther(receipt.gasUsed * receipt.effectiveGasPrice),
  })
  return address
}

async function main() {
  check(
    ["--broadcast", "--verify"].includes(mode),
    "Expected --broadcast or --verify"
  )
  check((await client.getChainId()) === 100, "Expected Gnosis Mainnet")
  const prior = await client.getTransaction({ hash: token.hash })
  check(
    prior.chainId === 100 &&
      prior.to === null &&
      isAddressEqual(prior.from, owner) &&
      isAddressEqual(
        getContractAddress({ from: owner, nonce: BigInt(prior.nonce) }),
        token.contract
      ),
    "Unexpected mock token deployment"
  )
  const editionBuild = artifact("PrizePoolEdition")
  const factoryBuild = artifact("PrizePoolFactory")
  const implementation = await deploy(
    "PrizePoolEdition",
    editionBuild,
    prior.nonce + 1
  )
  const factory = await deploy(
    "PrizePoolFactory",
    factoryBuild,
    prior.nonce + 2,
    implementation
  )
  const get = (functionName) =>
    client.readContract({
      address: factory,
      abi: factoryBuild.abi,
      functionName,
    })
  const [actualOwner, linked, count] = await Promise.all([
    get("owner"),
    get("editionImplementation"),
    get("editionCount"),
  ])
  check(
    isAddressEqual(actualOwner, owner) &&
      isAddressEqual(linked, implementation),
    "Incorrect factory configuration"
  )
  const deployment = {
    chainId: 100,
    owner,
    implementation,
    factory,
    token: token.contract,
  }
  save(join(output, "gnosis-mock-pools.json"), deployment)
  console.log("Verified", deployment, "editionCount", count)
}

main().catch((error) => {
  console.error(error.shortMessage ?? error.message)
  process.exitCode = 1
})
