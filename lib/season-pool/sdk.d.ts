// Narrow API of the optional SDK v3.2.0 edition module. The normal app build
// can type-check without downloading the private release or loading its code.
declare module "local-season-sdk" {
  import type { Abi, Address, Hex, WalletClient } from "viem"

  export const PRIZE_POOL_EDITION_ABI: Abi
  export enum ParticipantStatus {
    Registered,
    Claimed,
    Refunded,
    Cancelled,
  }
  export enum EditionState {
    Registering,
    RegistrationClosed,
    DisputeWindow,
    ClaimsOpen,
    RefundActive,
    Ended,
    Scheduled,
  }
  export interface PoolTransaction {
    hash: Hex
    wait(): Promise<{ status: number; blockNumber: bigint }>
  }
  export function entryPrice(
    ticket: bigint,
    feeBps: number,
    bounty: bigint
  ): bigint
  export class PrizePoolEditionClient {
    constructor(options: {
      address: Address
      publicClient: {
        readContract(args: {
          address: Address
          abi: Abi
          functionName: string
          args?: readonly unknown[]
        }): Promise<unknown>
      }
      walletClient?: WalletClient
    })
    config(): Promise<{
      asset: Address
      editionId: number
      registrationOpensAt: bigint
      startsAt: bigint
      registrationClosesAt: bigint
      cancelDeadline: bigint
      cancelFeeBps: number
      minParticipants: number
      disputeWindow: number
      claimWindow: number
      rootDeadline: bigint
      ticketPrice: bigint
      protocolFeeBps: number
      bountyPrice: bigint
    }>
    tiers(): Promise<Array<{ winners: number; bps: number }>>
    state(): Promise<EditionState>
    pool(): Promise<bigint>
    snapshotBalance(): Promise<bigint>
    totalClaimed(): Promise<bigint>
    prizeOf(rank: number): Promise<bigint>
    registeredCount(): Promise<bigint>
    cancelOpen(): Promise<boolean>
    entry(
      address: Address
    ): Promise<{ registeredAt: bigint; status: ParticipantStatus }>
    merkleRoot(): Promise<Hex>
    disputeDeadline(): Promise<bigint>
    claimDeadline(): Promise<bigint>
    refundDeadline(): Promise<bigint>
    approveTicket(): Promise<PoolTransaction | null>
    register(): Promise<PoolTransaction>
    cancelRegistration(): Promise<PoolTransaction>
    refund(account: Address): Promise<PoolTransaction>
    claim(
      account: Address,
      rank: number,
      proof: Hex[]
    ): Promise<PoolTransaction>
  }
}

declare module "local-season-merkle" {
  import type { Address, Hex } from "viem"
  export function verifyPrizePoolProof(
    root: Hex,
    account: Address,
    rank: number,
    prize: bigint,
    proof: Hex[]
  ): boolean
}
