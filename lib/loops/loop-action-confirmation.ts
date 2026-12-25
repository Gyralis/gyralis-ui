import { decodeEventLog, parseAbiItem, type Hash, type Hex } from "viem"

/** Emitted only after a successful receipt; entry is not a claim. */
export interface LoopActionConfirmation {
  action: "enter" | "claim"
  chainId: number
  transactionHash: Hash
  blockNumber: bigint
  logs?: readonly {
    address: string
    data: Hex
    topics: readonly Hex[]
    logIndex: number | null
  }[]
}

const registerEvents = [
  parseAbiItem(
    "event Register(address indexed sender,uint256 indexed periodNumber)"
  ),
  parseAbiItem("event Register(address indexed sender,uint256 periodNumber)"),
  parseAbiItem(
    "event Register(address indexed sender,address indexed token,uint256 indexed periodNumber)"
  ),
]

export function decodeRegistrationLog(log: {
  data: Hex
  topics: readonly Hex[]
}) {
  for (const event of registerEvents) {
    try {
      return decodeEventLog({
        abi: [event],
        data: log.data,
        topics: log.topics as [Hex, ...Hex[]],
      }).args
    } catch {
      // Try the next Register layout. Other receipt events are unrelated.
    }
  }
}
