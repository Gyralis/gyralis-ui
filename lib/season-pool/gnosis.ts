import { PrizePoolEditionClient } from "local-season-sdk"
import {
  erc20Abi,
  isAddressEqual,
  parseAbi,
  zeroAddress,
  type PublicClient,
} from "viem"
import { gnosis } from "viem/chains"

import {
  currentSeason,
  findSeason,
  gnosisMock,
  seasonTimeline,
} from "@/config/gnosis-season.mjs"
import { sdkVersion } from "@/config/season-sdk.mjs"

import { gnosisDeployment } from "./deployment"

const factoryAbi = parseAbi([
  "function editionImplementation() view returns (address)",
  "function editions(uint32) view returns (address)",
  "event EditionCreated(uint32 indexed editionId, address indexed edition, address indexed asset, uint128 ticketPrice)",
])

// Only the configured mock edition may become the approval spender. An edition
// ID is chosen by the factory owner and is not necessarily equal to editionCount.
export async function discoverGnosisSeason(
  client: PublicClient,
  editionId: number = currentSeason.editionId
) {
  const rules = findSeason(editionId)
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
    publicClient: client,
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
        scoringEndsAt: Number(
          seasonTimeline(config.registrationOpensAt, rules).scoringEndsAt
        ),
      })
    }
    end = start - 1n
  }
  throw new Error("Missing Gnosis factory creation event.")
}
