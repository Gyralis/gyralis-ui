// Public, trusted Gnosis rehearsal settings. Never load approval targets from
// leaderboard files, deployment manifests or URL parameters.
export const contracts = {
  factory: "0xCeAB303954AE26825f1687f62c1fCA69224e9F79",
  factoryBlock: 50027771n,
  implementation: "0xE67DeB30208666352d4450a183819FF48bE1334f",
  token: "0xa15c7355a89ba931b13d13338cfaA4292232f095",
  decimals: 6,
  totalSupply: 100_000_000n,
}

const fourPlayers = {
  ticket: "1", // mUSDC
  minParticipants: 4,
  tiers: [4000, 3000, 2000, 1000].map((bps) => ({ winners: 1, bps })),
  // All durations in seconds. Scoring can continue after late entry closes.
  schedule: {
    early: 5 * 60,
    late: 4 * 60,
    scoring: 0,
    publication: 3 * 60,
    dispute: 3 * 60,
    claim: 10 * 60,
  },
}

// Newest first. Prepend a new entry to launch another edition. Preserve the
// settings of deployed editions so their claims and refunds remain accessible.
export const editions = [
  { editionId: 4, ...fourPlayers },
  { editionId: 3, ...fourPlayers },
]
