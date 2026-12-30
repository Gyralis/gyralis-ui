import { getAddress, isAddress, parseUnits, zeroAddress } from "viem"
import { z } from "zod"

import { contracts, editions, ticketSeason } from "./gnosis-settings.mjs"

const address = z
  .string()
  .refine((s) => isAddress(s) && s !== zeroAddress)
  .transform((s) => getAddress(s))
export const gnosisMock = z
  .object({
    factory: address,
    factoryBlock: z.bigint().positive(),
    implementation: address,
    token: address,
    decimals: z.literal(6),
    totalSupply: z.bigint().positive(),
  })
  .strict()
  .parse(contracts)

const uint32 = z.number().int().min(0).max(0xffffffff)
const positive = uint32.min(1)
export const uiSeason = z
  .object({
    editionId: positive,
    guarantee: z
      .string()
      .regex(/^\d+(\.\d{1,6})?$/)
      .transform((value) => parseUnits(value, gnosisMock.decimals))
      .refine((value) => value > 0n)
      .nullable(),
    scoringSeconds: uint32,
  })
  .strict()
  .parse(ticketSeason)

// Only a pinned UI edition or a previously configured edition may be selected.
/** @param {string | number | null} id */
export function findUiSeason(id) {
  if (id === null || String(id) === String(uiSeason.editionId)) return uiSeason
  const rules = findSeason(id)
  if (rules)
    return {
      editionId: rules.editionId,
      scoringSeconds: rules.schedule.scoring,
      guarantee: null,
    }
}

const settings = z
  .object({
    editionId: positive,
    minParticipants: positive,
    ticket: z.string().regex(/^\d+(\.\d{1,6})?$/),
    tiers: z
      .array(z.object({ winners: positive, bps: positive.max(10000) }).strict())
      .min(1)
      .max(100),
    schedule: z
      .object({
        early: positive,
        late: uint32,
        scoring: uint32,
        publication: positive,
        // Minimums in the shortened mock implementation only.
        dispute: uint32.min(60),
        claim: uint32.min(180),
      })
      .strict(),
  })
  .strict()
  .transform(({ ticket, ...rules }) => ({
    ...rules,
    ticketPrice: parseUnits(ticket, gnosisMock.decimals),
  }))
  .refine(
    (s) =>
      s.ticketPrice > 0n &&
      s.ticketPrice * BigInt(s.minParticipants) <= gnosisMock.totalSupply,
    "Entry cost exceeds available mock supply or is zero."
  )
  .refine(
    (s) =>
      s.tiers.every(
        (t) =>
          BigInt(t.bps) * s.ticketPrice * BigInt(s.minParticipants) >= 10000n
      ),
    "A prize rounds down to zero."
  )
  .refine(
    (s) => s.tiers.reduce((n, t) => n + t.winners, 0) <= s.minParticipants,
    "Too many paid places."
  )
  .refine(
    (s) => s.tiers.reduce((n, t) => n + t.winners * t.bps, 0) === 10000,
    "Mock prizes must allocate 100% of the pool."
  )

export const seasonList = z
  .array(settings)
  .min(1)
  .refine(
    (list) => new Set(list.map((s) => s.editionId)).size === list.length,
    "Duplicate edition ID."
  )
export const seasons = seasonList.parse(editions)
export const currentSeason = seasons[0]

/** @param {string | number | null} id */
export function findSeason(id) {
  if (id === null) return currentSeason
  return seasons.find((s) => String(s.editionId) === String(id))
}

export function seasonTimeline(opensAt, { schedule }) {
  const startsAt = opensAt + BigInt(schedule.early)
  const registrationClosesAt = startsAt + BigInt(schedule.late)
  const scoringEndsAt = registrationClosesAt + BigInt(schedule.scoring)
  return {
    startsAt,
    registrationClosesAt,
    scoringEndsAt,
    rootDeadline: scoringEndsAt + BigInt(schedule.publication),
  }
}
