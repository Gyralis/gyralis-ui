// The public flag alone must never enable the mock in a deployed build.
export const gnosisSeasonEnabled =
  process.env.NODE_ENV === "development" &&
  process.env.NEXT_PUBLIC_LOCAL_SEASON === "gnosis"

export const anvilSeasonEnabled =
  process.env.NODE_ENV === "development" &&
  process.env.NEXT_PUBLIC_LOCAL_SEASON === "1"

export const localSeasonEnabled = anvilSeasonEnabled || gnosisSeasonEnabled
export const seasonNetwork = gnosisSeasonEnabled ? "Gnosis" : "Anvil"
