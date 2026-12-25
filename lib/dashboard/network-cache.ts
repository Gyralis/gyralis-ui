import type { ChainSnapshot, Network } from "./community"

export const COMMUNITY_CACHE_SECONDS = 300
const ttl = COMMUNITY_CACHE_SECONDS * 1000

// Next's Data Cache persists successful snapshots. Coalesce concurrent refreshes
// and back off a failed index, including on a cold start without a saved result.
export function networkReader(
  load: (network: Network, previous?: ChainSnapshot) => Promise<ChainSnapshot>
) {
  const pending = new Map<Network, Promise<ChainSnapshot>>()
  const last = new Map<Network, ChainSnapshot>()
  const retryAt = new Map<Network, number>()
  const remember = (snapshot: ChainSnapshot) => {
    const previous = last.get(snapshot.network)
    if (
      !previous ||
      (snapshot.blockNumber >= previous.blockNumber &&
        snapshot.checkedAt > previous.checkedAt)
    ) {
      last.set(snapshot.network, snapshot)
      retryAt.set(snapshot.network, Date.parse(snapshot.checkedAt) + ttl)
    }
  }
  const read = async (network: Network) => {
    const existing = pending.get(network)
    if (existing) return existing
    const previous = last.get(network)
    if ((retryAt.get(network) ?? 0) > Date.now()) {
      if (previous) return previous
      throw new Error(`${network} index unavailable`)
    }
    const next = load(network, previous)
      .then((snapshot) => {
        if (previous && snapshot.blockNumber < previous.blockNumber)
          throw new Error("Index moved backward")
        remember(snapshot)
        return snapshot
      })
      .catch(() => {
        retryAt.set(network, Date.now() + ttl)
        if (previous) return previous
        throw new Error(`${network} index unavailable`)
      })
      .finally(() => pending.delete(network))
    pending.set(network, next)
    return next
  }
  return Object.assign(read, { remember })
}
