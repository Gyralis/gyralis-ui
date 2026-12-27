import type { Snapshot } from "@markee_team/sdk"

export const placement = {
  kind: "board",
  chainId: 8453,
  address: "0x207e262B9eeF44A29c124d7B61Eb0f99374184A3",
} as const

// The SDK uses the returned view count directly in its HTML template.
function validateSnapshot(snapshot: Snapshot) {
  if (
    snapshot.chainId !== placement.chainId ||
    snapshot.board?.toLowerCase() !== placement.address.toLowerCase() ||
    snapshot.strategy !== "rent" ||
    snapshot.community ||
    !snapshot.entries.every(
      ({ views }) =>
        views === null || (Number.isSafeInteger(views) && views >= 0)
    )
  ) {
    throw new Error("Could not verify the Gyralis Markee board.")
  }
  // Keep wallet management available during a moderation outage.
  for (const entry of snapshot.entries) {
    if (
      !snapshot.autoModerationEnabled ||
      snapshot.freshness?.stale ||
      entry.moderated !== false ||
      entry.moderation?.state !== "visible"
    ) {
      entry.message = ""
      entry.moderated = entry.moderated === true ? true : null
    }
  }
  return snapshot
}

export const markeeFetch: typeof fetch = async (input, init) => {
  const path = new URL(input instanceof Request ? input.url : input).pathname
  if (!path.endsWith("/snapshot")) return fetch(input, init)

  const response = await fetch(input, { ...init, redirect: "error" })
  if (!response.ok) return response
  return Response.json(validateSnapshot(await response.json()))
}
