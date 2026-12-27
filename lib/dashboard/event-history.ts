import type { IndexedLoop } from "./community"

export interface IndexedEvent {
  id: string
  periodNumber: string
  timestamp: string
  payout?: string
  account: { id: string }
}

export interface EventHistory {
  firstRegistrationPeriods: Record<string, number>
  claims: NonNullable<IndexedLoop["claims"]>
  lastActivityByWallet: Record<string, number>
  latestTimestamp: number
}

export type EventSource = (
  entity: "registerEvents" | "claimEvents",
  expected: number,
  afterBlock?: number
) => Promise<IndexedEvent[]>

export class HistoryMismatch extends Error {}

interface IndexedTotals {
  registersCount: string
  claimsCount: string
  totalPayout: string
}

// Events are pinned to one indexed block. IDs order a page, never two snapshots.
export async function readEventHistory(
  totals: IndexedTotals,
  fetchEvents: EventSource,
  checkpoint?: { block: number; loop: IndexedLoop }
): Promise<EventHistory> {
  const registrations = Number(totals.registersCount)
  const claimsCount = Number(totals.claimsCount)
  const read = async (previous?: IndexedLoop): Promise<EventHistory> => {
    const addedRegistrations =
      registrations - (previous?.summary.totalRegistrationsCount ?? 0)
    const addedClaims = claimsCount - (previous?.summary.totalClaimsCount ?? 0)
    if (
      ![addedRegistrations, addedClaims].every(
        (n) => Number.isSafeInteger(n) && n >= 0
      )
    )
      throw new HistoryMismatch("Invalid event counts")
    const after = previous ? checkpoint?.block : undefined
    const [registered, claimed] = await Promise.all([
      addedRegistrations
        ? fetchEvents("registerEvents", addedRegistrations, after)
        : [],
      addedClaims ? fetchEvents("claimEvents", addedClaims, after) : [],
    ])
    if (
      registered.length !== addedRegistrations ||
      claimed.length !== addedClaims
    )
      throw new HistoryMismatch("Event count mismatch")

    const firstRegistrationPeriods = { ...previous?.firstRegistrationPeriods }
    const claims = { ...previous?.claims }
    const lastActivityByWallet = { ...previous?.lastActivityByWallet }
    let latestTimestamp = previous?.summary.updatedAt
      ? Date.parse(previous.summary.updatedAt) / 1000
      : 0
    function recordActivity(wallet: string, event: IndexedEvent) {
      const time = Number(event.timestamp)
      lastActivityByWallet[wallet] = Math.max(
        lastActivityByWallet[wallet] ?? 0,
        time
      )
      latestTimestamp = Math.max(latestTimestamp, time)
    }
    for (const event of registered) {
      const wallet = event.account.id.toLowerCase()
      const period = Number(event.periodNumber)
      firstRegistrationPeriods[wallet] = Math.min(
        firstRegistrationPeriods[wallet] ?? period,
        period
      )
      recordActivity(wallet, event)
    }
    for (const event of claimed) {
      const wallet = event.account.id.toLowerCase()
      const stats = claims[wallet]
      claims[wallet] = {
        count: (stats?.count ?? 0) + 1,
        payout: String(BigInt(stats?.payout ?? 0) + BigInt(event.payout!)),
      }
      recordActivity(wallet, event)
    }
    let count = 0
    let amount = 0n
    for (const entry of Object.values(claims)) {
      count += entry.count
      amount += BigInt(entry.payout)
    }
    if (count !== claimsCount || amount !== BigInt(totals.totalPayout))
      throw new HistoryMismatch("Indexed claims do not reconcile")
    return {
      firstRegistrationPeriods,
      claims,
      lastActivityByWallet,
      latestTimestamp,
    }
  }

  const previous = checkpoint?.loop
  if (
    previous?.firstRegistrationPeriods &&
    previous.claims &&
    previous.lastActivityByWallet
  ) {
    try {
      return await read(previous)
    } catch (error) {
      if (!(error instanceof HistoryMismatch)) throw error
      // A changed index or incomplete delta requires one reconciled rebuild.
    }
  }
  return read()
}
