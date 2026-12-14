import { DiscoverPage } from "@/components/participation/discover-page"
import { LoopRequirementsScope } from "@/components/participation/loop-requirements-scope"

export default function Page() {
  return (
    <LoopRequirementsScope>
      <DiscoverPage />
    </LoopRequirementsScope>
  )
}
