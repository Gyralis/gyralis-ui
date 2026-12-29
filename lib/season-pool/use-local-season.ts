"use client"

import { useEffect } from "react"
import { useSearchParams } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createPublicClient, erc20Abi, http } from "viem"
import { anvil, gnosis } from "viem/chains"
import { useAccount, useWalletClient } from "wagmi"

import { findSeason, gnosisMock, seasons } from "@/config/gnosis-season.mjs"
import {
  gnosisSeasonEnabled,
  localSeasonEnabled,
  seasonNetwork,
} from "@/config/local-season"

import {
  readSeasonPool,
  sendSeasonAction,
  watchSeasonPool,
  type SeasonAction,
} from "./client"
import { gnosisDeployment, localDeployment } from "./deployment"

export const seasonChain = gnosisSeasonEnabled ? gnosis : anvil
const interval = gnosisSeasonEnabled ? 5000 : 1000
const client = createPublicClient({
  chain: seasonChain,
  transport: http(seasonChain.rpcUrls.default.http[0], {
    batch: { batchSize: 10 },
    retryCount: gnosisSeasonEnabled ? 1 : 0,
    timeout: gnosisSeasonEnabled ? 6000 : 2500,
  }),
  pollingInterval: interval,
  cacheTime: 0,
})
const queryKey = ["local-season", seasonChain.id] as const

export function useLocalSeason() {
  const params = useSearchParams()
  const explicitEdition = gnosisSeasonEnabled ? params.get("edition") : null
  const selected = findSeason(explicitEdition)
  const editionId = selected?.editionId
  const { address, chainId } = useAccount()
  const onNetwork = chainId === seasonChain.id
  const wallet = useWalletClient({
    account: address,
    chainId: seasonChain.id,
    query: { enabled: localSeasonEnabled && onNetwork },
  })
  const cache = useQueryClient()
  const query = useQuery({
    queryKey: [...queryKey, editionId, explicitEdition, address ?? null],
    enabled: localSeasonEnabled && !!selected,
    retry: false,
    gcTime: 0,
    refetchInterval: interval,
    queryFn: async ({ signal }) => {
      if (!selected) throw new Error("Unknown mock edition.")
      const response = await fetch(
        gnosisSeasonEnabled
          ? `/api/seasons/local?edition=${selected.editionId}`
          : "/api/seasons/local",
        {
          cache: "no-store",
          signal,
        }
      )
      if (!response.ok) throw new Error("Season unavailable.")
      const raw = await response.json()
      if (gnosisSeasonEnabled && raw?.editionId !== editionId)
        throw new Error("Unexpected mock season.")
      if (
        gnosisSeasonEnabled &&
        raw?.pending === true &&
        raw.chainId === gnosis.id
      ) {
        // Keep the previous refund reachable until the next edition launches.
        const prior = seasons[1]
        if (explicitEdition === null && prior) {
          const previous = await fetch(
            `/api/seasons/local?edition=${prior.editionId}`,
            { cache: "no-store", signal }
          )
          if (previous.ok) {
            const deployment = gnosisDeployment.safeParse(
              await previous.json()
            ).data
            if (deployment?.editionId === prior.editionId) {
              const pool = await readSeasonPool(client, deployment, address)
              if (pool.state === "RefundActive" || pool.state === "ClaimsOpen")
                return {
                  active: { deployment, pool, leaderboard: pool.leaderboard },
                }
            }
          }
        }
        const balances = address
          ? await Promise.all([
              client.readContract({
                address: gnosisMock.token,
                abi: erc20Abi,
                functionName: "balanceOf",
                args: [address],
              }),
              client.getBalance({ address }),
            ])
          : undefined
        return {
          waiting: {
            editionId: selected.editionId,
            address,
            balance: balances?.[0],
            gas: balances?.[1],
          },
        }
      }
      const deployment = (
        gnosisSeasonEnabled ? gnosisDeployment : localDeployment
      ).parse(raw)
      const pool = await readSeasonPool(client, deployment, address)
      return { active: { deployment, pool, leaderboard: pool.leaderboard } }
    },
  })
  const result = query.isError ? undefined : query.data
  const data = result?.active
  const edition = data?.deployment.edition
  const deploymentHash = data?.deployment.deploymentBlockHash
  useEffect(() => {
    // Gnosis refreshes on its block cadence. Avoid creating public RPC filters.
    if (!edition || gnosisSeasonEnabled) return
    return watchSeasonPool(client, edition, () => {
      void cache.invalidateQueries({ queryKey })
    })
  }, [cache, edition, deploymentHash])

  const transaction = useMutation({
    mutationKey: [
      "local-season-action",
      seasonChain.id,
      deploymentHash,
      address,
    ],
    retry: false,
    mutationFn: async (action: SeasonAction) => {
      if (!data || !address || !onNetwork || !wallet.data)
        throw new Error(`Connect to the mock Season on ${seasonNetwork}.`)
      return sendSeasonAction(
        client,
        wallet.data,
        data.deployment,
        address,
        action
      )
    },
    onSettled: () => cache.invalidateQueries({ queryKey }),
  })

  return {
    data,
    rules: data ? findSeason(data.deployment.editionId) : selected,
    waiting: result?.waiting,
    error: query.error,
    onNetwork,
    walletReady: Boolean(wallet.data),
    walletError: wallet.error,
    transaction,
  }
}
