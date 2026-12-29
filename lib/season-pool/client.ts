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
  type PublicClient,
  type WalletClient,
} from "viem"
import { getBlock } from "viem/actions"
import { anvil, gnosis } from "viem/chains"

import { findSeason, seasonTimeline } from "@/config/gnosis-season.mjs"

import {
  gnosisDeployment,
  matchesDeployment,
  type LocalDeployment,
} from "./deployment"

const factoryAbi = parseAbi([
  "function editions(uint32) view returns (address)",
])

export async function readSeasonPool(
  client: PublicClient,
  deployment: LocalDeployment,
  account?: Address
) {
  const { edition, token, factory, editionId } = deployment
  if (deployment.chainId === gnosis.id) gnosisDeployment.parse(deployment)
  const [chainId, created, block] = await Promise.all([
    client.getChainId(),
    client.getBlock({ blockNumber: BigInt(deployment.deploymentBlock) }),
    client.getBlock(),
  ])
  // Anvil can reuse the exact same addresses and edition ID after a reset.
  if (
    chainId !== deployment.chainId ||
    created.hash !== deployment.deploymentBlockHash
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
  const [
    clone,
    config,
    state,
    pool,
    snapshotBalance,
    totalClaimed,
    count,
    tiers,
    cancelOpen,
    root,
    disputeDeadline,
    claimDeadline,
    refundDeadline,
    entry,
    balance,
    allowance,
    gasBalance,
  ] = await Promise.all([
    client.readContract({
      address: factory,
      abi: factoryAbi,
      functionName: "editions",
      args: [editionId],
      blockNumber,
    }),
    sdk.config(),
    sdk.state(),
    sdk.pool(),
    sdk.snapshotBalance(),
    sdk.totalClaimed(),
    sdk.registeredCount(),
    sdk.tiers(),
    sdk.cancelOpen(),
    sdk.merkleRoot(),
    sdk.disputeDeadline(),
    sdk.claimDeadline(),
    sdk.refundDeadline(),
    account && sdk.entry(account),
    account &&
      client.readContract({
        address: token,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [account],
        blockNumber,
      }),
    account &&
      client.readContract({
        address: token,
        abi: erc20Abi,
        functionName: "allowance",
        args: [account, edition],
        blockNumber,
      }),
    account && client.getBalance({ address: account, blockNumber }),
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
    const rules = findSeason(editionId)
    if (!rules) throw new Error("Unknown mock edition.")
    const times = seasonTimeline(config.registrationOpensAt, rules)
    if (
      config.ticketPrice !== rules.ticketPrice ||
      config.protocolFeeBps !== 0 ||
      config.cancelFeeBps !== 0 ||
      config.bountyPrice !== 0n ||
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
      throw new Error("Unexpected Gnosis mock fees, prizes or schedule.")
  }

  const { results, leaderboard: board } = deployment
  const leaderboard =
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
  const published =
    root !== zeroHash &&
    results?.chainId === chainId &&
    results?.root === root &&
    results.deploymentBlockHash === deployment.deploymentBlockHash &&
    results.snapshotBlockHash === leaderboard?.snapshotBlockHash &&
    results.editionId === editionId &&
    isAddressEqual(results.edition, edition)
  const item =
    published && account ? results.proofs[getAddress(account)] : undefined
  const row = item && leaderboard?.rows[item.rank - 1]
  const award =
    item &&
    row &&
    account &&
    isAddressEqual(row.account, account) &&
    row.prizeRaw === item.prize &&
    BigInt(item.prize) > 0n &&
    verifyPrizePoolProof(
      root,
      account,
      item.rank,
      BigInt(item.prize),
      item.proof
    ) &&
    (await sdk.prizeOf(item.rank)) === BigInt(item.prize)
      ? item
      : undefined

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
            gasBalance,
            canEnter,
            canCancel: registered && cancelOpen,
            canRefund: registered && state === EditionState.RefundActive,
            proofExpected:
              published &&
              !!leaderboard?.rows.some(
                (row) =>
                  isAddressEqual(row.account, account) &&
                  BigInt(row.prizeRaw) > 0n
              ),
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
  refresh: () => void
) {
  return client.watchContractEvent({
    address: edition,
    abi: PRIZE_POOL_EDITION_ABI,
    pollingInterval: 1000,
    onLogs: refresh,
  })
}

export type SeasonAction = {
  type: "approve" | "register" | "cancel" | "refund" | "claim"
}

// Every call corresponds to one explicit wallet signature. Check both providers
// before each signature, including the registration following an approval.
export async function sendSeasonAction(
  client: PublicClient,
  wallet: WalletClient,
  deployment: LocalDeployment,
  account: Address,
  action: SeasonAction
) {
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
  const sdk = new PrizePoolEditionClient({
    address: deployment.edition,
    publicClient: client,
    walletClient: wallet,
  })
  const submit = () => {
    switch (action.type) {
      case "approve":
      case "register":
        if (!player.canEnter) throw new Error("Entry is unavailable.")
        if (player.balance === undefined || player.balance < price)
          throw new Error("Insufficient mUSDC.")
        if (action.type === "approve") return sdk.approveTicket()
        if (player.allowance === undefined || player.allowance < price)
          throw new Error("Approve the entry fee first.")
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
  if (!tx || (await tx.wait()).status !== 1)
    throw new Error("Season transaction failed.")
  return tx.hash
}
