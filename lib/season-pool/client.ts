import { verifyPrizePoolProof } from "local-season-merkle"
import {
  EditionState,
  entryPrice,
  ParticipantStatus,
  PRIZE_POOL_EDITION_ABI,
  PrizePoolEditionClient,
} from "local-season-sdk"
import {
  erc20Abi,
  getAddress,
  isAddressEqual,
  parseAbi,
  zeroHash,
  type Address,
  type Hash,
  type PublicClient,
  type WalletClient,
} from "viem"
import { getBlock } from "viem/actions"
import { anvil, gnosis } from "viem/chains"

import {
  findSeason,
  findUiSeason,
  seasonTimeline,
} from "@/config/gnosis-season.mjs"

import {
  gnosisDeployment,
  matchesDeployment,
  type LocalDeployment,
} from "./deployment"

const factoryAbi = parseAbi([
  "function editions(uint32) view returns (address)",
])

// One verified deployment per configured Gnosis edition. Wallet state and
// prize tiers stay live (the operator can change tiers during registration).
const verified = new Map<
  number,
  {
    client: PublicClient
    edition: Address
    block: number
    hash: Hash
    config: Awaited<ReturnType<PrizePoolEditionClient["config"]>>
    lastState: EditionState
  }
>()

// Remember only the last successful proof per client. The current root,
// snapshot hash, prize pool and wallet entry are still checked on every poll.
const verifiedPrize = new WeakMap<PublicClient, string>()

export async function readSeasonPool(
  client: PublicClient,
  deployment: LocalDeployment,
  account?: Address,
  mode: "fresh" | "poll" = "fresh"
) {
  const { edition, token, factory, editionId } = deployment
  const isGnosis = deployment.chainId === gnosis.id
  if (isGnosis) gnosisDeployment.parse(deployment) // Pins the factory and token.
  const cached =
    isGnosis && mode === "poll" ? verified.get(editionId) : undefined
  const reuse =
    cached?.client === client &&
    cached.edition === edition &&
    cached.block === deployment.deploymentBlock &&
    cached.hash === deployment.deploymentBlockHash
  if (isGnosis && !reuse) verified.delete(editionId)
  const [chainId, created, block] = await Promise.all([
    reuse ? gnosis.id : client.getChainId(),
    reuse
      ? cached
      : client.getBlock({ blockNumber: BigInt(deployment.deploymentBlock) }),
    client.getBlock(),
  ])
  // Anvil can reuse the exact same addresses and edition ID after a reset.
  if (
    chainId !== deployment.chainId ||
    created.hash !== deployment.deploymentBlockHash ||
    block.number < BigInt(deployment.deploymentBlock)
  ) {
    throw new Error("The chain has changed. Refresh the Season deployment.")
  }
  const blockNumber = block.number
  const sdk = new PrizePoolEditionClient({
    address: edition,
    publicClient: {
      readContract: (args) => client.readContract({ ...args, blockNumber }),
    },
  })
  // Batch the likely reads with state(). On the first post-registration
  // block, include the possible settlement deadlines until we know the phase.
  const beforeClose = block.timestamp < BigInt(deployment.registrationClosesAt)
  const hint = reuse
    ? cached.lastState
    : beforeClose
    ? EditionState.Registering
    : "settlement"
  function phaseReads(phase: EditionState | "settlement") {
    const settlement = phase === "settlement"
    const registering = phase === EditionState.Registering
    const review = phase === EditionState.DisputeWindow
    const claiming = phase === EditionState.ClaimsOpen || settlement
    const refunding = phase === EditionState.RefundActive || settlement
    const ended = phase === EditionState.Ended
    const results = review || claiming || ended
    return Promise.all([
      results ? sdk.snapshotBalance() : 0n,
      claiming || ended ? sdk.totalClaimed() : 0n,
      account && registering ? sdk.cancelOpen() : false,
      results || phase === EditionState.RegistrationClosed
        ? sdk.merkleRoot()
        : zeroHash,
      results || refunding ? sdk.disputeDeadline() : 0n,
      claiming || ended ? sdk.claimDeadline() : 0n,
      refunding || ended ? sdk.refundDeadline() : 0n,
      account && registering
        ? client.readContract({
            address: token,
            abi: erc20Abi,
            functionName: "allowance",
            args: [account, edition],
            blockNumber,
          })
        : undefined,
      account && (registering || claiming || refunding)
        ? client.getBalance({ address: account, blockNumber })
        : undefined,
    ] as const)
  }
  const [clone, config, state, pool, count, tiers, entry, balance, prefetched] =
    await Promise.all([
      reuse
        ? cached.edition
        : client.readContract({
            address: factory,
            abi: factoryAbi,
            functionName: "editions",
            args: [editionId],
            blockNumber,
          }),
      reuse ? cached.config : sdk.config(),
      sdk.state(),
      sdk.pool(),
      sdk.registeredCount(),
      sdk.tiers(),
      account && sdk.entry(account),
      account &&
        client.readContract({
          address: token,
          abi: erc20Abi,
          functionName: "balanceOf",
          args: [account],
          blockNumber,
        }),
      isGnosis || beforeClose ? phaseReads(hint) : undefined,
    ])
  if (
    !isAddressEqual(clone, edition) ||
    !isAddressEqual(config.asset, token) ||
    config.editionId !== editionId ||
    config.startsAt !== BigInt(deployment.startsAt) ||
    config.registrationClosesAt !== BigInt(deployment.registrationClosesAt)
  ) {
    throw new Error("The configured Season does not match the contracts.")
  }
  if (chainId === gnosis.id) {
    const selected = findUiSeason(editionId)
    if (!selected) throw new Error("Unknown Season.")
    if (
      config.protocolFeeBps !== 0 ||
      config.cancelFeeBps !== 0 ||
      config.bountyPrice !== 0n ||
      config.ticketPrice <= 0n ||
      Number(config.registrationClosesAt) + selected.scoringSeconds !==
        deployment.scoringEndsAt ||
      BigInt(deployment.scoringEndsAt) > config.rootDeadline
    )
      throw new Error("Unexpected Gnosis fees or schedule.")

    // Keep exact checks for deployments with an operator plan. For a new
    // factory ID the verified contract supplies the schedule, price and tiers.
    const rules = findSeason(editionId)
    if (rules) {
      const times = seasonTimeline(config.registrationOpensAt, rules)
      if (
        config.ticketPrice !== rules.ticketPrice ||
        config.minParticipants !== rules.minParticipants ||
        config.startsAt !== times.startsAt ||
        config.cancelDeadline !== times.startsAt ||
        config.registrationClosesAt !== times.registrationClosesAt ||
        config.rootDeadline !== times.rootDeadline ||
        BigInt(deployment.scoringEndsAt) !== times.scoringEndsAt ||
        config.disputeWindow !== rules.schedule.dispute ||
        config.claimWindow !== rules.schedule.claim ||
        tiers.length !== rules.tiers.length ||
        tiers.some(
          (tier, i) =>
            tier.winners !== rules.tiers[i].winners ||
            tier.bps !== rules.tiers[i].bps
        )
      )
        throw new Error("Unexpected Gnosis fees, prizes or schedule.")
    }
    if (mode === "poll" && (!reuse || state !== cached.lastState)) {
      verified.set(editionId, {
        client,
        edition,
        block: deployment.deploymentBlock,
        hash: deployment.deploymentBlockHash,
        config: Object.freeze(config),
        lastState: state,
      })
    }
  }

  // A transition may require different fields. Never use a previous phase
  // to decide which actions are valid, or mix reads from different blocks.
  const covered =
    hint === state ||
    (hint === "settlement" &&
      state !== EditionState.Scheduled &&
      state !== EditionState.Registering)
  const [
    snapshotBalance,
    totalClaimed,
    cancelOpen,
    root,
    disputeDeadline,
    claimDeadline,
    refundDeadline,
    allowance,
    gasBalance,
  ] = covered && prefetched ? prefetched : await phaseReads(state)

  const { results, leaderboard: board } = deployment
  const leaderboard =
    state !== EditionState.RefundActive &&
    !(state === EditionState.Ended && refundDeadline > 0n) &&
    board &&
    matchesDeployment(board, deployment) &&
    block.timestamp >= BigInt(deployment.scoringEndsAt) &&
    Number(count) === board.rows.length &&
    (root !== zeroHash ? snapshotBalance : pool) === BigInt(board.poolRaw) &&
    blockNumber >= BigInt(board.snapshotBlock) &&
    (await client.getBlock({ blockNumber: BigInt(board.snapshotBlock) }))
      .hash === board.snapshotBlockHash
      ? board
      : undefined
  const proofOnly = isGnosis && !board
  const published =
    root !== zeroHash &&
    results?.chainId === chainId &&
    results?.root === root &&
    results.deploymentBlockHash === deployment.deploymentBlockHash &&
    (proofOnly ||
      results.snapshotBlockHash === leaderboard?.snapshotBlockHash) &&
    results.editionId === editionId &&
    isAddressEqual(results.edition, edition)
  const item =
    published && account ? results.proofs[getAddress(account)] : undefined
  const row = item && leaderboard?.rows[item.rank - 1]
  let award
  if (
    item &&
    results &&
    account &&
    (proofOnly ||
      (row &&
        isAddressEqual(row.account, account) &&
        row.prizeRaw === item.prize)) &&
    BigInt(item.prize) > 0n
  ) {
    const key = JSON.stringify([
      chainId,
      editionId,
      edition,
      deployment.deploymentBlockHash,
      results.snapshotBlockHash,
      root,
      snapshotBalance.toString(),
      account,
      item.rank,
      item.prize,
      item.proof,
    ])
    const prize = BigInt(item.prize)
    if (mode === "fresh") verifiedPrize.delete(client)
    if (verifiedPrize.get(client) === key) {
      award = item
    } else if (
      verifyPrizePoolProof(root, account, item.rank, prize, item.proof) &&
      (await sdk.prizeOf(item.rank)) === prize
    ) {
      if (mode === "poll") verifiedPrize.set(client, key)
      award = item
    }
  }

  // An absent entry has the same zero status as a registered participant.
  const hasEntry = !!entry && entry.registeredAt > 0n
  const registered = hasEntry && entry.status === ParticipantStatus.Registered
  const canEnter =
    state === EditionState.Registering &&
    (!hasEntry || entry.status === ParticipantStatus.Cancelled)
  return {
    blockNumber,
    timestamp: block.timestamp,
    state: EditionState[state],
    config,
    pool,
    snapshotBalance,
    totalClaimed,
    count: Number(count),
    tiers,
    root,
    rootPublished: root !== zeroHash,
    published,
    leaderboard:
      state === EditionState.RegistrationClosed || published
        ? leaderboard
        : undefined,
    disputeDeadline,
    claimDeadline,
    refundDeadline,
    price: entryPrice(
      config.ticketPrice,
      config.protocolFeeBps,
      config.bountyPrice
    ),
    wallet:
      account && entry
        ? {
            account,
            status: hasEntry ? ParticipantStatus[entry.status] : "Unregistered",
            registeredAt: entry.registeredAt,
            balance,
            allowance,
            gasBalance:
              state === EditionState.Registering ||
              state === EditionState.RefundActive ||
              state === EditionState.ClaimsOpen
                ? gasBalance
                : undefined,
            canEnter,
            canCancel: registered && cancelOpen,
            canRefund: registered && state === EditionState.RefundActive,
            proofExpected:
              published &&
              (!!item ||
                !!leaderboard?.rows.some(
                  (row) =>
                    isAddressEqual(row.account, account) &&
                    BigInt(row.prizeRaw) > 0n
                )),
            award,
            claimsOpen:
              registered && state === EditionState.ClaimsOpen && !!award,
          }
        : null,
  }
}

export function watchSeasonPool(
  client: PublicClient,
  edition: Address,
  refresh: (blockNumber?: bigint) => void
) {
  return client.watchContractEvent({
    address: edition,
    abi: PRIZE_POOL_EDITION_ABI,
    pollingInterval: 1000,
    onLogs: (logs) => refresh(logs.at(-1)?.blockNumber ?? undefined),
  })
}

export type SeasonAction = {
  type: "join" | "approve" | "register" | "cancel" | "refund" | "claim"
}

export type RegistrationStage =
  | "approvalRequest"
  | "approvalPending"
  | "approved"
  | "paymentRequest"
  | "paymentPending"
  | "paid"

// Join requests the exact fee only when needed. Check both providers again
// before asking the wallet for the separate registration signature.
export async function sendSeasonAction(
  client: PublicClient,
  wallet: WalletClient,
  deployment: LocalDeployment,
  account: Address,
  action: SeasonAction,
  signal?: AbortSignal,
  onProgress?: (stage: RegistrationStage) => void
): Promise<{ hash: Hash; blockNumber: bigint }> {
  if (
    !wallet.account ||
    !isAddressEqual(wallet.account.address, account) ||
    wallet.chain?.id !== deployment.chainId ||
    (await wallet.getChainId()) !== deployment.chainId
  ) {
    throw new Error(
      `Connect the selected wallet to ${
        deployment.chainId === anvil.id ? "Anvil (31337)" : "Gnosis (100)"
      }.`
    )
  }
  const walletBlock = await getBlock(wallet, {
    blockNumber: BigInt(deployment.deploymentBlock),
  })
  if (walletBlock?.hash !== deployment.deploymentBlockHash) {
    throw new Error(
      deployment.chainId === anvil.id
        ? "The wallet is connected to a different local chain."
        : "The wallet is connected to a different Gnosis network."
    )
  }
  const { wallet: player, price } = await readSeasonPool(
    client,
    deployment,
    account
  )
  if (!player) throw new Error("Connect your wallet.")
  signal?.throwIfAborted()
  const needsApproval =
    action.type === "join" &&
    player.allowance !== undefined &&
    player.allowance < price
  const sdk = new PrizePoolEditionClient({
    address: deployment.edition,
    publicClient: client,
    walletClient: wallet,
  })
  const submit = () => {
    switch (action.type) {
      case "join":
      case "approve":
      case "register":
        if (!player.canEnter) throw new Error("Entry is unavailable.")
        if (player.balance === undefined || player.balance < price)
          throw new Error("Insufficient mUSDC.")
        if (action.type === "approve" || needsApproval) {
          onProgress?.("approvalRequest")
          return sdk.approveTicket()
        }
        if (player.allowance === undefined || player.allowance < price)
          throw new Error("Approve the entry fee first.")
        onProgress?.("paymentRequest")
        return sdk.register()
      case "cancel":
        if (!player.canCancel) throw new Error("Cancellation is unavailable.")
        return sdk.cancelRegistration()
      case "refund":
        if (!player.canRefund) throw new Error("Refunds are unavailable.")
        return sdk.refund(account)
      case "claim":
        if (!player.claimsOpen || !player.award)
          throw new Error("Prize claims are unavailable.")
        return sdk.claim(account, player.award.rank, player.award.proof)
    }
  }
  const tx = await submit()
  if (!tx) throw new Error("Season transaction failed.")
  const approval = action.type === "approve" || needsApproval
  const payment =
    action.type === "register" || (action.type === "join" && !needsApproval)
  if (approval) onProgress?.("approvalPending")
  if (payment) onProgress?.("paymentPending")
  const receipt = await tx.wait()
  if (receipt.status !== 1) throw new Error("Season transaction failed.")
  if (payment) onProgress?.("paid")
  if (needsApproval) {
    signal?.throwIfAborted()
    onProgress?.("approved")
    return sendSeasonAction(
      client,
      wallet,
      deployment,
      account,
      { type: "register" },
      signal,
      onProgress
    )
  }
  return { hash: tx.hash, blockNumber: receipt.blockNumber }
}
