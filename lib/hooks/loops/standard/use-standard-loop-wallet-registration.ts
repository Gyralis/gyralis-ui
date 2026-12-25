"use client"

import { queryOptions, useQuery, type QueryClient } from "@tanstack/react-query"
import { isAddress, type Address } from "viem"

import {
  decodeRegistrationLog,
  type LoopActionConfirmation,
} from "@/lib/loops/loop-action-confirmation"

interface RegistrationScope {
  address: Address
  chainId: number
  currentPeriod?: bigint
  enabled?: boolean
  user?: Address
}

function registrationKey({
  address,
  chainId,
  currentPeriod,
  user,
}: RegistrationScope) {
  return [
    "standard-loop",
    "wallet-registration",
    chainId,
    address.toLowerCase(),
    user?.toLowerCase(),
    currentPeriod == null ? undefined : (currentPeriod + 1n).toString(),
  ] as const
}

export function cacheConfirmedRegistration(
  client: QueryClient,
  scope: RegistrationScope,
  receipt: {
    status: "success" | "reverted"
    logs: LoopActionConfirmation["logs"]
  }
) {
  const { address, currentPeriod, user } = scope
  if (receipt.status !== "success" || !user || currentPeriod == null)
    return false
  const matches = receipt.logs?.some((log) => {
    if (log.address.toLowerCase() !== address.toLowerCase()) return false
    const args = decodeRegistrationLog(log)
    return (
      args?.sender.toLowerCase() === user.toLowerCase() &&
      args.periodNumber === currentPeriod + 1n
    )
  })
  if (!matches) return false

  const queryKey = registrationKey(scope)
  // Cancel the older read before publishing the receipt so a late negative cannot win.
  void client.cancelQueries({ queryKey, exact: true })
  client.setQueryData(queryKey, true)
  return true
}

export function walletRegistrationQuery({
  address,
  chainId,
  currentPeriod,
  enabled = true,
  user,
}: RegistrationScope) {
  return queryOptions({
    queryKey: registrationKey({ address, chainId, currentPeriod, user }),
    queryFn: async ({ client, queryKey, signal }): Promise<boolean> => {
      // The post-transaction refresh can force a refetch even while data is fresh.
      if (client.getQueryData(queryKey) === true) return true
      if (!user || currentPeriod == null) {
        throw new Error("Wallet registration is not ready")
      }

      const params = new URLSearchParams({
        chainId: chainId.toString(),
        loopAddress: address,
        periodNumber: (currentPeriod + 1n).toString(),
        userAddress: user,
      })
      const response = await fetch(
        `/api/loops/registration-status?${params.toString()}`,
        { cache: "no-store", signal }
      )
      const payload = (await response.json()) as {
        error?: string
        result?: { registered?: boolean }
        success?: boolean
      }
      if (!response.ok || !payload.success || !payload.result) {
        throw new Error(payload.error ?? "Registration status lookup failed")
      }

      return Boolean(payload.result.registered)
    },
    enabled:
      enabled &&
      isAddress(address) &&
      Boolean(user) &&
      currentPeriod != null &&
      currentPeriod > 0n,
    // A proven registration cannot become false within this wallet/Loop/period.
    staleTime: (query) => (query.state.data === true ? Infinity : 10_000),
    refetchOnWindowFocus: true,
    retry: 1,
  })
}

export function useStandardLoopWalletRegistration(scope: RegistrationScope) {
  const query = useQuery(walletRegistrationQuery(scope))
  return {
    error: query.error,
    isError: query.isError,
    isFetching: query.isFetching,
    isLoading: query.isLoading,
    refetch: query.refetch,
    registeredForNextPeriod: query.data ?? false,
  }
}
