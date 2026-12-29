import assert from "node:assert/strict"
import { readFile, rename, writeFile } from "node:fs/promises"
import { join } from "node:path"
import {
  createTestClient,
  createWalletClient,
  http,
  publicActions,
  zeroHash,
} from "viem"
import { anvil } from "viem/chains"

import { loadSdk, output, sdkVersion } from "./artifacts.mjs"
import { openClaims, prepareResults, publishResults } from "./settlement.mjs"

const read = async (name) =>
  JSON.parse(await readFile(join(output, name), "utf8"))
async function main() {
  const manifest = await read("deployment.json")
  const rpc = anvil.rpcUrls.default.http[0]
  assert.equal(manifest.chainId, anvil.id)
  assert.equal(manifest.rpcUrl, rpc)
  assert.equal(manifest.sdkVersion, sdkVersion)
  const transport = http(rpc, { retryCount: 0, batch: true })
  const client = createTestClient({
    mode: "anvil",
    chain: anvil,
    transport,
    cacheTime: 0,
    pollingInterval: 200,
  }).extend(publicActions)
  assert.match(
    await client.request({ method: "web3_clientVersion" }),
    /^anvil/i
  )
  assert.equal(await client.getChainId(), anvil.id)
  const created = await client.getBlock({
    blockNumber: BigInt(manifest.deploymentBlock),
  })
  assert.equal(created.hash, manifest.deploymentBlockHash)
  const { sdk, merkle } = await loadSdk()
  const edition = new sdk.PrizePoolEditionClient({
    address: manifest.edition,
    publicClient: client,
  })
  const root = await edition.merkleRoot()
  let results
  if (root === zeroHash) {
    const board = await read("leaderboard.json")
    results = await prepareResults(client, manifest, board, sdk, merkle)
    // Make the proofs available before broadcasting the local root.
    const file = join(output, "merkle.json")
    const temp = file + "." + process.pid + ".tmp"
    await writeFile(temp, JSON.stringify(results, null, 2) + "\n")
    await rename(temp, file)
    const wallet = createWalletClient({
      chain: anvil,
      account: manifest.operator,
      transport,
    })
    console.log(
      "Published on Anvil",
      await publishResults(client, wallet, results, sdk)
    )
  } else {
    results = await read("merkle.json")
    assert.equal(results.deploymentBlockHash, manifest.deploymentBlockHash)
    assert.equal(results.edition, manifest.edition)
    assert.equal(results.root, root)
  }
  await openClaims(client, results, sdk)
  console.log("Claims open on Anvil", results.root)
}
main().catch((error) => {
  console.error(error.shortMessage ?? error.message)
  process.exitCode = 1
})
