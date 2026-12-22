import {
  LoopCardsData,
  SoneiumLoopCardsData,
  type LoopCardData,
} from "@/data/loops-data"
import type { upcomingGardensLoop } from "@/data/upcoming-loops"

import { TRUE_LOOPER_REQUIRED_CLAIMS } from "./true-looper-claims"

export function activeDirectoryLoops(chainId?: number) {
  const roster = chainId === 1868 ? SoneiumLoopCardsData : LoopCardsData
  return roster.filter((loop) => loop.enabled)
}

export type GuideLoop = LoopCardData | typeof upcomingGardensLoop
export type RequirementsTarget = GuideLoop | "all"

export function requirementsView(
  target: RequirementsTarget,
  chainId?: number,
  selectedId?: number
) {
  const tabs = target === "all" ? activeDirectoryLoops(chainId) : []
  const loop =
    target === "all"
      ? tabs.find((item) => item.id === selectedId) ?? tabs[0]
      : target
  return loop && ("releaseMonth" in loop || loop.enabled)
    ? { loop, tabs }
    : null
}

export function passportRequirement(minScore: number) {
  return Number.isFinite(minScore) && minScore > 0
    ? `You need a Human Passport score of ${minScore} or higher.`
    : "Your wallet needs a synced Human Passport score."
}

interface LoopGuide {
  tab: string
  summary: string
  steps: [string, string, string]
  action?: { label: string; href: string }
}

export function loopRequirements(loop: GuideLoop): LoopGuide {
  if (loop.gardensCommunity === "any") {
    return {
      tab: "Gardens",
      summary:
        "Members of any Gardens community can join when this Loop opens.",
      steps: [
        "Connect the wallet you use on Gardens.",
        "Paste your community’s contract address below and check your membership.",
        "When the Loop opens, select Register on the Loop card.",
      ],
    }
  }
  const providerLink = (label: string) =>
    loop.eligibilityUrl ? { label, href: loop.eligibilityUrl } : undefined

  switch (loop.eligibilityProvider) {
    case "gardens":
      return {
        tab: loop.by,
        summary: `This Loop is for ${loop.by} members on Gardens.`,
        steps: [
          "Connect your Gyralis wallet to Gardens.",
          `Join ${loop.by} on ${loop.chainName} and confirm your membership.`,
          "Return to Gyralis and select Register on the Loop card.",
        ],
        action: providerLink(`Join ${loop.by}`),
      }
    case "blockscout":
      return {
        tab: "Blockscout",
        summary: "Redeem the Gyralis offer with your Blockscout Merits.",
        steps: [
          "Connect your Gyralis wallet to Blockscout Merits.",
          "Open Spend Merits and redeem the Gyralis offer.",
          "Return to Gyralis and select Register on the Loop card.",
        ],
        action: providerLink("Redeem offer"),
      }
    case "rwagmi":
      return {
        tab: "RWAGMI",
        summary: "Use the wallet that launched your B20 token on Base.",
        steps: [
          "Launch a B20 token on RWAGMI or use one you already created.",
          "Select Set up RWAGMI and paste the token address.",
          "Select Check and Save, then select Register on the Loop card.",
        ],
        action: providerLink("Launch token"),
      }
    case "gyralis":
      return {
        tab: loop.title.replace(/^Soneium /, ""),
        summary: `Make ${TRUE_LOOPER_REQUIRED_CLAIMS} claims in total across 1Hive Gardens and Blockscout Merits.`,
        steps: [
          "Switch to Gnosis and use the same wallet for both networks.",
          `Claim from either Loop until you reach ${TRUE_LOOPER_REQUIRED_CLAIMS} combined claims.`,
          "Switch back to Soneium and select Register.",
        ],
      }
  }
}
