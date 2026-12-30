// The public flag alone must never enable the mock in a deployed build.
export const gnosisSeasonEnabled =
  process.env.NODE_ENV === "development" &&
  process.env.NEXT_PUBLIC_LOCAL_SEASON === "gnosis"

export const anvilSeasonEnabled =
  process.env.NODE_ENV === "development" &&
  process.env.NEXT_PUBLIC_LOCAL_SEASON === "1"

// The sample scoring model is opt-in and never runs alongside a deployment.
export const seasonPreviewEnabled =
  process.env.NODE_ENV === "development" &&
  process.env.NEXT_PUBLIC_LOCAL_SEASON === "preview"

export const localSeasonEnabled = anvilSeasonEnabled || gnosisSeasonEnabled
export const seasonNetwork = gnosisSeasonEnabled ? "Gnosis" : "Anvil"
