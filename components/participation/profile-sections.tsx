"use client"

import { useState, type ReactNode } from "react"
import { LuWallet } from "react-icons/lu"
import { useAccount } from "wagmi"

import type { ProfilePageData } from "@/lib/profile/get-profile-page-data"
import { WalletConnect } from "@/components/blockchain/wallet-connect"

import { FilterTabs, PageIntro } from "./participation-ui"
import { SeasonScore } from "./season-panels"
import { SeasonPreview } from "./season-preview"

export function ProfileSections({
  data,
  children,
  achievements,
  loops,
}: {
  data?: ProfilePageData
  children?: ReactNode
  achievements?: ReactNode
  loops?: ReactNode
}) {
  const [tab, setTab] = useState("Overview")
  const { address, isConnected } = useAccount()
  if (!data)
    return (
      <>
        <PageIntro
          title="Profile"
          description="Your claims, streaks and achievements."
        />
        <section className="p-empty p-surface">
          <LuWallet aria-hidden />
          <h2>Connect your wallet</h2>
          <p>See your activity, Gyra Points and global rank.</p>
          <WalletConnect />
        </section>
      </>
    )

  const own =
    isConnected && address?.toLowerCase() === data.address.toLowerCase()
  const tabs = own
    ? ["Overview", "Achievements", "Seasons", "Loops"]
    : ["Overview", "Achievements", "Loops"]
  const current = tabs.includes(tab) ? tab : "Overview"
  return (
    <>
      <PageIntro
        title={own ? "My profile" : "Public profile"}
        description={
          own
            ? "Your claims, streaks and achievements."
            : `Claims, streaks and achievements for ${data.address.slice(
                0,
                6
              )}…${data.address.slice(-4)}.`
        }
      />
      <FilterTabs
        items={tabs}
        value={current}
        onChange={setTab}
        label="Profile sections"
      />
      {current === "Overview" && (
        <div className="p-legacy-view p-live-profile">{children}</div>
      )}
      {current === "Achievements" && (
        <div className="p-legacy-view">{achievements}</div>
      )}
      {current === "Seasons" && (
        <>
          <SeasonPreview title="Your Season" />
          <SeasonScore />
        </>
      )}
      {current === "Loops" && <div className="p-legacy-view">{loops}</div>}
    </>
  )
}
