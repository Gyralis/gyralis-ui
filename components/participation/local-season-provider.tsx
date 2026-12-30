"use client"

import { createContext, useContext, type ReactNode } from "react"

import { useLocalSeason } from "@/lib/season-pool/use-local-season"

const ContractSeason = createContext<ReturnType<typeof useLocalSeason> | null>(
  null
)

// The ticket, sidebar and collapsed summary share one poll and wallet session.
export function LocalSeasonProvider({ children }: { children: ReactNode }) {
  const season = useLocalSeason()
  return (
    <ContractSeason.Provider value={season}>{children}</ContractSeason.Provider>
  )
}

export function useContractSeason() {
  const season = useContext(ContractSeason)
  if (!season) throw new Error("Contract season requires LocalSeasonProvider")
  return season
}
