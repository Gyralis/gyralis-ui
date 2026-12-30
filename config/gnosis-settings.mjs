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

// UI target, independent of operator deployment scripts. Amounts are in mUSDC.
// Use null for no guarantee. Scoring continues off-chain after entry closes.
export const ticketSeason = {
  editionId: 9,
  guarantee: "150",
  scoringSeconds: 0,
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

const twoPlayers = {
  ticket: "1",
  minParticipants: 2,
  tiers: [7500, 2500].map((bps) => ({ winners: 1, bps })),
  schedule: fourPlayers.schedule,
}

// Operator configurations and historical checks. The UI can follow a deployed
// edition without first duplicating its schedule or prize tiers here.
export const editions = [
  {
    editionId: 9,
    ...twoPlayers,
    schedule: {
      early: 10 * 60,
      late: 10 * 60,
      scoring: 0,
      publication: 10 * 60,
      dispute: 10 * 60,
      claim: 10 * 60,
    },
  },
  { editionId: 8, ...twoPlayers },
  { editionId: 7, ...twoPlayers },
  {
    editionId: 6,
    ticket: "1",
    minParticipants: 3,
    tiers: [5000, 3000, 2000].map((bps) => ({ winners: 1, bps })),
    schedule: fourPlayers.schedule,
  },
  { editionId: 5, ...fourPlayers },
  { editionId: 4, ...fourPlayers },
  { editionId: 3, ...fourPlayers },
]
