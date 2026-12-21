import { loopDashboardMeta } from "@/data/loop-dashboard-meta"
import { LoopCardsData } from "@/data/loops-data"
import { base, gnosis } from "viem/chains"

import {
  decodeRegistrationLog,
  type LoopActionConfirmation,
} from "@/lib/loops/loop-action-confirmation"

import type { RegistrationActivityItem } from "./types"

/** Registration is proven by a successful receipt log, never inferred from a claim. */
export function confirmedRegistrationActivity(
  confirmation: LoopActionConfirmation,
  now = Date.now()
) {
  const result: { wallet: string; item: RegistrationActivityItem }[] = []
  const chain = [gnosis, base].find(
    (entry) => entry.id === confirmation.chainId
  )
  if (!chain) return result
  for (const log of confirmation.logs ?? []) {
    if (log.logIndex == null) continue
    const loop = LoopCardsData.find(
      (entry) =>
        entry.enabled &&
        entry.historyLoopKey &&
        entry.chainId === chain.id &&
        entry.address?.toLowerCase() === log.address.toLowerCase()
    )
    if (!loop?.historyLoopKey) continue
    const args = decodeRegistrationLog(log)
    if (!args) continue
    const meta = loopDashboardMeta[loop.historyLoopKey]
    result.push({
      wallet: args.sender.toLowerCase(),
      item: {
        kind: "registration",
        id: `${chain.id}:${confirmation.transactionHash.toLowerCase()}-${
          log.logIndex
        }`,
        chainId: chain.id,
        chainName: chain.name,
        loopName: meta.title,
        logoSrc: meta.logoSrc,
        loopAddress: log.address.toLowerCase(),
        period: args.periodNumber.toString(),
        periodKind: "next",
        timestamp: Math.floor(now / 1000),
        transactionUrl: `${chain.blockExplorers.default.url}/tx/${confirmation.transactionHash}`,
        transactionHash: confirmation.transactionHash.toLowerCase(),
        logIndex: log.logIndex,
        blockNumber: Number(confirmation.blockNumber),
        source: "receipt",
      },
    })
  }
  return result
}
