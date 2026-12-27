import type { ReactNode } from "react"
import { unstable_noStore as noStore } from "next/cache"

import { LoopRequirementsProvider } from "./loop-requirements-dialog"

export function LoopRequirementsScope({ children }: { children: ReactNode }) {
  // Read the same runtime threshold as the provider routes, never the card copy.
  noStore()
  const minScore = Number(process.env.THRESHOLD_SCORE ?? 0)
  return (
    <LoopRequirementsProvider passportMinScore={minScore}>
      {children}
    </LoopRequirementsProvider>
  )
}
