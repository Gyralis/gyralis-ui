"use client"

import { createContext, useContext } from "react"

import {
  activeDirectoryLoops,
  type RequirementsTarget,
} from "@/lib/loops/loop-requirements"

type OpenRequirements = (
  target: RequirementsTarget,
  trigger?: HTMLElement
) => void

export const LoopRequirementsContext = createContext<OpenRequirements | null>(
  null
)

// Legacy claim cards outside the participation pages keep their original links.
export function useRequirementsAction(chainId: number, address?: string) {
  const open = useContext(LoopRequirementsContext)
  if (!open || !address) return
  const loop = activeDirectoryLoops(chainId).find(
    (item) =>
      item.chainId === chainId &&
      item.address?.toLowerCase() === address.toLowerCase()
  )
  if (!loop) return
  return {
    label: "How to qualify",
    onClick: () => open(loop),
  }
}
