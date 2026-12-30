import { PrizePoolEditionClient } from "local-season-sdk"
import {
  erc20Abi,
  isAddressEqual,
  parseAbi,
  zeroAddress,
  type PublicClient,
} from "viem"
import { gnosis } from "viem/chains"

import { findUiSeason, gnosisMock, uiSeason } from "@/config/gnosis-season.mjs"
import { sdkVersion } from "@/config/season-sdk.mjs"

import { gnosisDeployment } from "./deployment"

const factoryAbi = parseAbi([
  "function editionImplementation() view returns (address)",
  "function editions(uint32) view returns (address)",
  "event EditionCreated(uint32 indexed editionId, address indexed edition, address indexed asset, uint128 ticketPrice)",
])

// The API checks the creation hash on each poll until the chain finalizes it.
// Providers without a finalized tag continue to use the hash check.
export function createGnosisDeploymentReader(client: PublicClient) {
  type Deployment = NonNullable<
    Awaited<ReturnType<typeof discoverGnosisSeason>>
  >
  const discovered = new Map<
    number,
    {
      deployment: Deployment
      finalized: boolean
      nextCheck: number
    }
  >()

  // A pending factory slot only needs one read until it becomes nonzero.
  // Always verify the full deployment again after detection.
  const waiting = new Set<number>()
  return async (editionId: number) => {
    if (waiting.has(editionId)) {
      const address = await client.readContract({
        address: gnosisMock.factory,
        abi: factoryAbi,
        functionName: "editions",
        args: [editionId],
      })
      if (address === zeroAddress) return null
      waiting.delete(editionId)
    }
    const cached = discovered.get(editionId)
    if (cached) {
      const { deployment } = cached
      if (cached.finalized) return deployment
      const blockNumber = BigInt(deployment.deploymentBlock)
      let isFinal = false
      if (Date.now() >= cached.nextCheck) {
        cached.nextCheck = Date.now() + 60_000
        const finalized = await client
          .getBlock({ blockTag: "finalized" })
          .catch(() => null)
        isFinal = !!finalized && finalized.number >= blockNumber
      }
      const block = await client.getBlock({ blockNumber })
      if (block.hash === deployment.deploymentBlockHash) {
        if (isFinal) cached.finalized = true
        return deployment
      }
      discovered.delete(editionId)
    }
    const result = await discoverGnosisSeason(client, editionId)
    if (!result) waiting.add(editionId)
    else
      discovered.set(editionId, {
        deployment: result,
        finalized: false,
        nextCheck: 0,
      })
    return result
  }
}

// Only the configured mock edition may become the approval spender. An edition
// ID is chosen by the factory owner and is not necessarily equal to editionCount.
export async function discoverGnosisSeason(
  client: PublicClient,
  editionId: number = uiSeason.editionId
) {
  const rules = findUiSeason(editionId)
  if (!rules) throw new Error("Unknown mock edition.")
  const { factory, factoryBlock, token, implementation } = gnosisMock
  const [chainId, block] = await Promise.all([
    client.getChainId(),
    client.getBlock(),
  ])
  if (chainId !== gnosis.id || block.number < factoryBlock) {
    throw new Error("Expected Gnosis Mainnet.")
  }
  const blockNumber = block.number
  const contract = { address: factory, abi: factoryAbi, blockNumber }
  const asset = { address: token, abi: erc20Abi, blockNumber }
  const [linked, edition, decimals, supply] = await Promise.all([
    client.readContract({ ...contract, functionName: "editionImplementation" }),
    client.readContract({
      ...contract,
      functionName: "editions",
      args: [editionId],
    }),
    client.readContract({ ...asset, functionName: "decimals" }),
    client.readContract({ ...asset, functionName: "totalSupply" }),
  ])
  if (
    !isAddressEqual(linked, implementation) ||
    decimals !== gnosisMock.decimals ||
    supply !== gnosisMock.totalSupply
  ) {
    throw new Error("Unexpected Gnosis mock contracts.")
  }
  if (edition === zeroAddress) return null

  const pool = new PrizePoolEditionClient({
    address: edition,
    publicClient: {
      readContract: (args) => client.readContract({ ...args, blockNumber }),
    },
  })
  const config = await pool.config()
  if (!isAddressEqual(config.asset, token) || config.editionId !== editionId) {
    throw new Error("Unexpected Gnosis Season.")
  }

  // Search recent blocks first and respect public RPC log range limits.
  let end = blockNumber
  while (end >= factoryBlock) {
    const start = end - factoryBlock < 4999n ? factoryBlock : end - 4999n
    const [created] = await client.getLogs({
      address: factory,
      event: factoryAbi[2],
      args: { editionId, edition, asset: token },
      fromBlock: start,
      toBlock: end,
      strict: true,
    })
    if (created) {
      return gnosisDeployment.omit({ leaderboard: true, results: true }).parse({
        chainId,
        factory,
        token,
        editionId,
        edition,
        rpcUrl: gnosis.rpcUrls.default.http[0],
        sdkVersion,
        deploymentBlock: Number(created.blockNumber),
        deploymentBlockHash: created.blockHash,
        startsAt: Number(config.startsAt),
        registrationClosesAt: Number(config.registrationClosesAt),
        scoringEndsAt:
          Number(config.registrationClosesAt) + rules.scoringSeconds,
      })
    }
    end = start - 1n
  }
  throw new Error("Missing Gnosis factory creation event.")
}
