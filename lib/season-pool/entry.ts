import type { readSeasonPool } from "./client"

type Pool = Awaited<ReturnType<typeof readSeasonPool>>

// The contract uses Ended for both successful and failed editions. Only
// a failed edition has a nonzero refund deadline after the window closes.
export function seasonCancellation(pool: Pool) {
  const { state, wallet, count, config, refundDeadline } = pool
  if (state !== "RefundActive" && !(state === "Ended" && refundDeadline > 0n))
    return null
  const reason =
    count < config.minParticipants
      ? `${count} of ${config.minParticipants} required entries.`
      : pool.disputeDeadline > 0n
      ? "The results were disputed."
      : "Results were not published in time."
  return { reason, message: cancellationMessage(wallet, count) }
}

function cancellationMessage(wallet: Pool["wallet"], count: number) {
  if (wallet?.status === "Cancelled")
    return "You already cancelled your registration and received your fee back."
  if (wallet?.status === "Refunded") return "Your refund was paid."
  if (count === 0) return "No one registered. No entry fees to refund."
  if (!wallet) return "Connect your wallet to check your refund status."
  if (wallet.status !== "Registered")
    return "This wallet did not register. Switch to the wallet that paid the entry fee."
  return wallet.canRefund
    ? "Claim your refund before the deadline."
    : "The refund window has closed."
}

export function exitAction(pool: Pool) {
  const { wallet, state } = pool
  if (wallet?.canRefund)
    return { type: "refund", label: "Claim refund", enabled: true } as const
  if (state !== "Registering" || wallet?.status !== "Registered") return null
  return {
    type: "cancel",
    label: "Cancel registration",
    enabled: wallet.canCancel,
  } as const
}

// Only show the next signature the current wallet can make. The write path
// rechecks the same contract conditions against a fresh block before sending.
export function entryStep({ wallet, price }: Pick<Pool, "wallet" | "price">) {
  if (!wallet) return "connect"
  if (!wallet.canEnter && !wallet.canCancel)
    return wallet.status === "Registered" ? "locked" : "closed"
  if (!wallet.gasBalance) return "gas"
  if (wallet.canCancel) return "cancel"
  if ((wallet.balance ?? 0n) < price) return "funds"
  return (wallet.allowance ?? 0n) < price ? "approve" : "register"
}

export function remainingTime(deadline: bigint, timestamp: bigint) {
  const seconds = Math.max(0, Number(deadline - timestamp))
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  if (hours >= 24) return `${Math.floor(hours / 24)}d ${hours % 24}h`
  if (hours > 0) return `${hours}h ${minutes % 60}m`
  return [minutes, seconds % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":")
}
