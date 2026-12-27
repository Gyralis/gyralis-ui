import { getCurrentSeason } from "@/lib/scoring/seasons"
import { LoopDirectory } from "@/components/participation/loop-directory"
import { LoopRequirementsScope } from "@/components/participation/loop-requirements-scope"

export default function LoopsPage() {
  return (
    <LoopRequirementsScope>
      <LoopDirectory activeSeasonId={getCurrentSeason()?.id} />
    </LoopRequirementsScope>
  )
}
