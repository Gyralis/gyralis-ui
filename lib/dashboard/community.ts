import type { DashboardLoopSummary } from "./types"

export type Network = "Gnosis" | "Base"

export interface IndexedLoop {
  summary: DashboardLoopSummary
  tokenAddress: string | null
  tokenSymbol: string
  tokenDecimals: number
  // Only the old, aggregate-only Dashboard cache lacks membership records.
  registrations: string[] | null
  firstRegistrationPeriods?: Record<string, number>
  lastActivityByWallet?: Record<string, number>
  claims: Record<string, { count: number; payout: string }> | null
}

export interface ChainSnapshot {
  chainId: number
  network: Network
  checkedAt: string
  blockNumber: number
  blockHash?: string
  blockTimestamp?: number
  deployment?: string
  loops: IndexedLoop[]
}

export interface WalletTotals {
  registered: number
  claimed: number
  checkedAt: string
}

export interface CommunityCoverage {
  networks: Network[]
  checkedAt: string
  cached: { network: Network; checkedAt: string }[]
  unavailable: Network[]
  walletCountAsOf?: string
}

// Only include networks with wallet-level history. Archived aggregates cannot
// establish overlap or identify an individual wallet's most recent activity.
export function walletRetention(loops: IndexedLoop[], now = Date.now()) {
  const networks = new Set<string>()
  const claims = new Map<string, number>()
  const active = new Set<string>()
  const cutoff = now / 1000 - 30 * 86400
  for (const loop of loops) {
    if (!loop.claims || !loop.lastActivityByWallet) continue
    networks.add(loop.summary.meta.chainName)
    for (const [address, stats] of Object.entries(loop.claims)) {
      const key = address.toLowerCase()
      claims.set(key, (claims.get(key) ?? 0) + stats.count)
    }
    for (const [address, last] of Object.entries(loop.lastActivityByWallet)) {
      if (last >= cutoff && last <= now / 1000)
        active.add(address.toLowerCase())
    }
  }
  if (!networks.size) return null
  const counts = [...claims.values()]
  return {
    networks: [...networks],
    active30Days: active.size,
    thresholds: [10, 30, 100].map((minimum) => ({
      minimum,
      wallets: counts.filter((count) => count >= minimum).length,
    })),
  }
}

export function registeredWalletStats(loops: IndexedLoop[]) {
  const registered = new Set<string>()
  const claimed = new Set<string>()
  for (const loop of loops) {
    if (!loop.registrations || !loop.claims) return null
    for (const wallet of loop.registrations)
      registered.add(wallet.toLowerCase())
    for (const wallet of Object.keys(loop.claims))
      claimed.add(wallet.toLowerCase())
  }
  const converted = [...registered].filter((wallet) =>
    claimed.has(wallet)
  ).length
  return {
    registered: registered.size,
    claimed: claimed.size,
    neverClaimed: registered.size - converted,
    conversion: registered.size ? (100 * converted) / registered.size : null,
  }
}

export function communityTotals(
  loops: IndexedLoop[],
  legacy?: WalletTotals,
  address?: string
) {
  if (!loops.length) throw new Error("No indexed Loops")
  const wallets = registeredWalletStats(loops)
  const user = address?.toLowerCase()
  let claims = 0,
    registrations = 0,
    personalClaims = 0,
    personalLoops = 0
  let hny = 0n,
    personalHny = 0n
  let hasHny = false
  for (const loop of loops) {
    const { summary } = loop
    registrations += summary.totalRegistrationsCount
    claims += summary.totalClaimsCount
    if (!loop.registrations || !loop.claims) continue
    const isHny =
      summary.meta.chainName === "Gnosis" && summary.meta.tokenSymbol === "HNY"
    if (isHny) hasHny = true
    for (const [wallet, stats] of Object.entries(loop.claims)) {
      const key = wallet.toLowerCase()
      const payout = isHny ? BigInt(stats.payout) : 0n
      hny += payout
      if (key === user) {
        personalClaims += stats.count
        personalLoops++
        personalHny += payout
      }
    }
  }
  // Adding per-loop wallet counts would double-count people across Loops.
  if (!wallets && !legacy && loops.length !== 1)
    throw new Error("Missing wallet history")
  const units = (amount: bigint) => Number(amount / 10n ** 15n) / 1000
  return {
    claims,
    registrations,
    loopers:
      wallets?.registered ??
      legacy?.registered ??
      loops[0].summary.uniqueUserCount,
    claimers:
      wallets?.claimed ??
      legacy?.claimed ??
      loops[0].summary.uniqueClaimUserCount,
    walletConversionPercent: wallets?.conversion ?? null,
    registeredOnly: wallets?.neverClaimed ?? null,
    hny: hasHny ? units(hny) : null,
    personal:
      user && wallets
        ? {
            claims: personalClaims,
            loops: personalLoops,
            hny: units(personalHny),
          }
        : null,
  }
}

export function coverageNote(coverage: CommunityCoverage) {
  const date = (iso: string) =>
    new Date(iso).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    })
  const messages = coverage.cached.map(({ network, checkedAt }) =>
    coverage.walletCountAsOf === checkedAt
      ? `${network} activity and unique wallet counts are from ${date(
          checkedAt
        )}.`
      : `${network} activity is from ${date(checkedAt)}.`
  )
  if (coverage.unavailable.length)
    messages.push(
      `${coverage.unavailable.join(
        " and "
      )} activity is temporarily unavailable and excluded.`
    )
  if (
    coverage.walletCountAsOf &&
    !coverage.cached.some(
      (entry) => entry.checkedAt === coverage.walletCountAsOf
    )
  )
    messages.push(
      `Unique wallet counts are from ${date(coverage.walletCountAsOf)}.`
    )
  return messages.join(" ")
}
