import type { ReactNode } from "react"

import { PageIntro } from "@/components/participation/participation-ui"

import "./dashboard.css"

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PageIntro
        title="Dashboard"
        description="Track registrations, claims, and rewards across the entire Gyralis ecosystem."
      />
      <div className="p-dashboard">{children}</div>
    </>
  )
}
