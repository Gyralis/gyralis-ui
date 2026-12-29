// P7.3 only. A single deployment issues exactly 100 mUSDC to one player.
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import {
  createPublicClient,
  encodeDeployData,
  formatEther,
  formatUnits,
  getAddress,
  getContractAddress,
  http,
  isAddress,
  isAddressEqual,
  keccak256,
  parseEventLogs,
  parseUnits,
  zeroAddress,
} from "viem"
import { gnosis } from "viem/chains"

import { output } from "../artifacts.mjs"
import { gnosisSigner } from "./gnosis-signer.mjs"

const intentFile = join(output, "gnosis-token-transaction.json")
const receiptFile = join(output, "gnosis-token-receipt.json")
const amount = parseUnits("100", 6)
const client = createPublicClient({
  chain: gnosis,
  transport: http("https://rpc.gnosischain.com", { retryCount: 1 }),
})
const json = (value) =>
  JSON.stringify(value, (_, x) => (typeof x === "bigint" ? x.toString() : x), 2)
const load = (path) => JSON.parse(readFileSync(path, "utf8"))
function check(condition, message) {
  if (!condition) throw new Error(message)
}

async function verify({ hash, from, contract }, recipient, data, abi) {
  console.log("Gnosis transaction", hash)
  const receipt = await client.waitForTransactionReceipt({
    hash,
    confirmations: 2,
    timeout: 120_000,
  })
  check(
    receipt.transactionHash === hash,
    "Transaction was replaced. Check the explorer."
  )
  const raw = await client.request({
    method: "eth_getTransactionReceipt",
    params: [hash],
  })
  check(
    raw?.blockHash === receipt.blockHash,
    "Receipt block changed. Retry verification."
  )
  writeFileSync(receiptFile, json(raw) + "\n")
  check(
    receipt.status === "success" &&
      receipt.contractAddress &&
      isAddressEqual(receipt.contractAddress, contract),
    "Deployment failed or address mismatch."
  )
  const tx = await client.getTransaction({ hash })
  check(
    tx.chainId === 100 &&
      tx.to === null &&
      tx.value === 0n &&
      isAddressEqual(tx.from, from) &&
      tx.input === data,
    "Unexpected deployment transaction."
  )
  const transfers = parseEventLogs({
    abi,
    logs: receipt.logs,
    eventName: "Transfer",
    strict: true,
  })
  const mint = transfers[0]
  check(
    transfers.length === 1 &&
      isAddressEqual(mint.address, contract) &&
      mint.args.from === zeroAddress &&
      isAddressEqual(mint.args.to, recipient) &&
      mint.args.amount === amount,
    "Unexpected mint event."
  )
  const read = (functionName, ...args) =>
    client.readContract({
      address: contract,
      abi,
      functionName,
      args,
      blockNumber: receipt.blockNumber,
    })
  const [balance, supply, decimals, symbol] = await Promise.all([
    read("balanceOf", recipient),
    read("totalSupply"),
    read("decimals"),
    read("symbol"),
  ])
  check(
    balance === amount &&
      supply === amount &&
      decimals === 6 &&
      symbol === "mUSDC",
    "Unexpected on-chain allocation."
  )
  console.log(
    json({
      status: receipt.status,
      block: receipt.blockNumber,
      hash,
      from,
      contract,
      recipient,
      balance: formatUnits(balance, decimals),
      supply: formatUnits(supply, decimals),
      symbol,
      gasUsed: receipt.gasUsed,
      feeXdai: formatEther(receipt.gasUsed * receipt.effectiveGasPrice),
      receiptFile,
    })
  )
}

async function main() {
  const [, , mode, address] = process.argv
  check(
    ["--check", "--broadcast", "--receipt"].includes(mode) &&
      isAddress(address) &&
      address !== zeroAddress,
    "Expected --check, --broadcast or --receipt followed by the recipient address."
  )
  const recipient = getAddress(address)
  const { abi, bytecode } = load(join(output, "out/MockUSDC.sol/MockUSDC.json"))
  check(
    keccak256(bytecode.object) ===
      "0x30646ef84236c9c6c5891b97b6e5be3307ac1d8e5610e788506f981fc97a894f",
    "MockUSDC build changed. Review before deploying."
  )
  const data = encodeDeployData({
    abi,
    bytecode: bytecode.object,
    args: [[recipient], amount],
  })
  check((await client.getChainId()) === 100, "Expected Gnosis Mainnet.")
  if (existsSync(intentFile)) {
    const intent = load(intentFile)
    check(
      intent.recipient === recipient,
      "A deployment for another recipient is already recorded."
    )
    return verify(intent, recipient, data, abi)
  }
  check(
    mode !== "--receipt" && !existsSync(receiptFile),
    "Missing transaction record. Check the explorer."
  )
  const account = gnosisSigner()
  const from = account.address
  console.log("Deployer", from, "Recipient", recipient, "Supply 100 mUSDC")
  const balance = await client.getBalance({ address: from })
  console.log("Deployer xDAI", formatEther(balance))
  check(balance > 0n, "Fund the dedicated deployer with xDAI for gas.")
  const [estimate, fees, nonce, latest] = await Promise.all([
    client.estimateGas({ account: from, data }),
    client.estimateFeesPerGas({ type: "eip1559" }),
    client.getTransactionCount({ address: from, blockTag: "pending" }),
    client.getTransactionCount({ address: from, blockTag: "latest" }),
  ])
  check(nonce === latest, "Deployer has a pending transaction.")
  const gas = (estimate * 120n) / 100n
  const ceiling = gas * fees.maxFeePerGas
  const contract = getContractAddress({ from, nonce: BigInt(nonce) })
  console.log(
    json({
      estimatedGas: estimate,
      maxCostXdai: formatEther(ceiling),
      predictedContract: contract,
    })
  )
  check(balance >= ceiling, "Insufficient gas balance.")
  if (mode !== "--broadcast") return
  const serializedTransaction = await account.signTransaction({
    chainId: 100,
    type: "eip1559",
    nonce,
    gas,
    ...fees,
    value: 0n,
    data,
  })
  const hash = keccak256(serializedTransaction)
  const intent = { hash, from, recipient, contract }
  // Persist before sending so a timeout or rerun cannot create a second token.
  writeFileSync(intentFile, json(intent) + "\n", { flag: "wx" })
  console.log("Submitting", hash)
  const sent = await client.sendRawTransaction({ serializedTransaction })
  check(sent === hash, "Unexpected transaction hash.")
  await verify(intent, recipient, data, abi)
}

main().catch((error) => {
  // Never log raw RPC payloads, signed transaction bytes or key material.
  console.error(error.shortMessage ?? error.message)
  process.exitCode = 1
})
