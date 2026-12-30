"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import {
  queryOptions,
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import {
  createPublicClient,
  formatUnits,
  http,
  isAddressEqual,
  type Address,
} from "viem"
import { anvil, gnosis } from "viem/chains"
import { useAccount, useWalletClient } from "wagmi"

import { findUiSeason } from "@/config/gnosis-season.mjs"
import {
  gnosisSeasonEnabled,
  localSeasonEnabled,
  seasonNetwork,
} from "@/config/local-season"
import { notify } from "@/lib/notifications"

import {
  readSeasonPool,
  sendSeasonAction,
  watchSeasonPool,
  type RegistrationStage,
  type SeasonAction,
} from "./client"
import {
  gnosisDeployment,
  localDeployment,
  type LocalDeployment,
} from "./deployment"

export const seasonChain = gnosisSeasonEnabled ? gnosis : anvil
const interval = gnosisSeasonEnabled ? 5000 : 1000
const client = createPublicClient({
  chain: seasonChain,
  batch: { multicall: gnosisSeasonEnabled },
  transport: http(seasonChain.rpcUrls.default.http[0], {
    batch: { batchSize: 10 },
    retryCount: gnosisSeasonEnabled ? 1 : 0,
    timeout: gnosisSeasonEnabled ? 6000 : 2500,
  }),
  pollingInterval: interval,
  cacheTime: 0,
})
const queryKey = ["local-season", seasonChain.id] as const

export type SeasonPoolSnapshot = Awaited<ReturnType<typeof readSeasonPool>> & {
  observedAt: number
}

type SeasonSnapshot = {
  waiting?: { editionId: number }
  active?: {
    deployment: LocalDeployment
    pool: SeasonPoolSnapshot
    leaderboard: LocalDeployment["leaderboard"]
  }
}

// The ticket can keep its public fields during a wallet switch. Never carry
// over an entry, balance, allowance or prize, even for a single render.
function publicRegistration(
  snapshot?: SeasonSnapshot
): SeasonSnapshot | undefined {
  const active = snapshot?.active
  if (active?.pool.state !== "Registering") return undefined
  return { active: { ...active, pool: { ...active.pool, wallet: null } } }
}

// One parsed response per configured URL. A 304 only permits reusing the
// payload. Prize eligibility still comes from the current block and wallet.
const responses = new Map<
  string,
  { etag: string; deployment: LocalDeployment }
>()

async function fetchDeployment(editionId: number, signal: AbortSignal) {
  const url = gnosisSeasonEnabled
    ? `/api/seasons/local?edition=${editionId}`
    : "/api/seasons/local"
  const cached = responses.get(url)
  const response = await fetch(url, {
    cache: "no-store",
    signal,
    headers: cached ? { "If-None-Match": cached.etag } : undefined,
  })
  if (response.status === 304 && cached) return cached.deployment
  if (!response.ok) return undefined
  responses.delete(url)
  const raw = await response.json()
  if (gnosisSeasonEnabled && raw?.editionId !== editionId)
    throw new Error("Unexpected mock season.")
  if (gnosisSeasonEnabled && raw?.pending === true && raw.chainId === gnosis.id)
    return null
  const deployment = (
    gnosisSeasonEnabled ? gnosisDeployment : localDeployment
  ).parse(raw)
  const etag = response.headers.get("etag")
  if (etag && (deployment.leaderboard || deployment.results))
    responses.set(url, { etag, deployment })
  return deployment
}

export function seasonQueryOptions(
  editionId: number | undefined,
  address?: Address
) {
  return queryOptions<SeasonSnapshot>({
    queryKey: [...queryKey, editionId, address ?? null],
    enabled: localSeasonEnabled && !!editionId,
    retry: false,
    gcTime: 0,
    staleTime: interval,
    placeholderData: (previous, previousQuery) =>
      editionId && previousQuery?.queryKey[2] === editionId
        ? publicRegistration(previous)
        : undefined,
    queryFn: async ({ signal }) => {
      if (!editionId) throw new Error("Unknown mock edition.")
      const deployment = await fetchDeployment(editionId, signal)
      if (deployment === undefined) throw new Error("Season unavailable.")
      if (deployment === null) return { waiting: { editionId } }
      const pool = await readSeasonPool(client, deployment, address, "poll")
      return {
        active: {
          deployment,
          pool: { ...pool, observedAt: Date.now() },
          leaderboard: pool.leaderboard,
        },
      }
    },
    refetchInterval: ({ state }) =>
      state.status === "success" && state.data?.active?.pool.state === "Ended"
        ? false
        : interval,
  })
}

// Anchor both countdowns to the same read. Opening the dialog in between
// polls must not restart the clock. Only the contract decides eligibility.
export function useSeasonTimestamp({
  timestamp,
  observedAt,
  state,
}: SeasonPoolSnapshot) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!gnosisSeasonEnabled || state === "Ended") return
    let timer: number
    function tick() {
      const current = Date.now()
      setNow(current)
      timer = window.setTimeout(tick, 1000 - ((current - observedAt) % 1000))
    }
    tick()
    return () => window.clearTimeout(timer)
  }, [observedAt, state])
  if (!gnosisSeasonEnabled || !observedAt || state === "Ended") return timestamp
  return timestamp + BigInt(Math.max(0, Math.floor((now - observedAt) / 1000)))
}

export function useLocalSeason() {
  const params = useSearchParams()
  const explicitEdition = gnosisSeasonEnabled ? params.get("edition") : null
  const selected = findUiSeason(explicitEdition)
  const editionId = selected?.editionId
  const { address, chainId } = useAccount()
  const onNetwork = chainId === seasonChain.id
  const wallet = useWalletClient({
    account: address,
    chainId: seasonChain.id,
    query: { enabled: localSeasonEnabled && onNetwork },
  })
  const cache = useQueryClient()
  const options = useMemo(
    () => seasonQueryOptions(editionId, address),
    [editionId, address]
  )
  const key = options.queryKey
  const query = useQuery(options)
  const result = query.isError ? publicRegistration(query.data) : query.data
  const checkingWallet = query.isPlaceholderData && !!address
  const data = result?.active
  const walletReady = !!(
    address &&
    data?.pool.wallet &&
    wallet.data?.account &&
    isAddressEqual(wallet.data.account.address, address) &&
    isAddressEqual(data.pool.wallet.account, address)
  )
  const edition =
    data?.pool.state === "Ended" ? undefined : data?.deployment.edition
  const deploymentHash = data?.deployment.deploymentBlockHash
  // A poll, a receipt and an Anvil event can all observe the same block.
  // Join a running read and only repeat it if it predates confirmation.
  const refresh = useCallback(
    async (blockNumber?: bigint) => {
      const current = () => cache.getQueryState<typeof query.data>(key)
      const needsRead = () => {
        const active = current()?.data?.active
        return (
          !!active &&
          active.deployment.deploymentBlockHash === deploymentHash &&
          (blockNumber === undefined || active.pool.blockNumber < blockNumber)
        )
      }
      if (!needsRead()) return
      const pending = current()?.fetchStatus === "fetching"
      const refetch = () =>
        cache.refetchQueries(
          { queryKey: key, exact: true, type: "active" },
          { cancelRefetch: false }
        )
      await refetch()
      if (pending && blockNumber !== undefined && needsRead()) await refetch()
    },
    [cache, key, deploymentHash]
  )
  useEffect(() => {
    // Gnosis refreshes on its block cadence. Avoid creating public RPC filters.
    if (!edition || gnosisSeasonEnabled) return
    return watchSeasonPool(client, edition, refresh)
  }, [edition, refresh])

  // Stop a pending two-signature flow if its wallet or season changes.
  const session = useRef<AbortController>()
  const [registrationStage, setRegistrationStage] =
    useState<RegistrationStage>()
  useEffect(() => {
    const controller = new AbortController()
    session.current = controller
    setRegistrationStage(undefined)
    return () => controller.abort()
  }, [address, chainId, deploymentHash, editionId])
  const mutationKey = [
    "local-season-action",
    seasonChain.id,
    deploymentHash,
    address,
  ] as const
  const pending = useIsMutating({ mutationKey, exact: true }) > 0
  const transaction = useMutation({
    mutationKey,
    retry: false,
    mutationFn: async (action: SeasonAction) => {
      if (!data || !address || !onNetwork || !wallet.data || !walletReady)
        throw new Error(`Connect to the Season on ${seasonNetwork}.`)
      const signal = session.current?.signal
      setRegistrationStage(undefined)
      const receipt = await sendSeasonAction(
        client,
        wallet.data,
        data.deployment,
        address,
        action,
        signal,
        (stage) => {
          if (!signal?.aborted) setRegistrationStage(stage)
        }
      )
      await refresh(receipt.blockNumber)
      // Only the final receipt confirms entry. Polls and token approvals don't.
      if (!signal?.aborted) {
        const label = `Season ${String(data.deployment.editionId).padStart(
          2,
          "0"
        )}`
        if (action.type === "join" || action.type === "register") {
          notify({
            type: "success",
            title: "Registration confirmed",
            description: `Welcome to ${label}!`,
          })
        } else if (action.type === "cancel") {
          notify({
            type: "success",
            title: `Unregistered from ${label}`,
            description: data.pool.config.cancelFeeBps
              ? "Your refund was issued minus the cancellation fee."
              : `${formatUnits(
                  data.pool.price,
                  6
                )} mUSDC was returned to your wallet.`,
          })
        }
      }
      return receipt.hash
    },
  })

  return {
    data,
    checkingWallet,
    rules: selected,
    waiting: result?.waiting,
    error: query.error,
    onNetwork,
    walletReady,
    walletError: wallet.error,
    pending,
    registrationStage: transaction.isPending ? registrationStage : undefined,
    transaction,
  }
}
