"use client"

import { useEffect, useRef } from "react"
import dynamic from "next/dynamic"
import { motion, useIsPresent } from "framer-motion"
import {
  LuChevronDown,
  LuPanelRightClose,
  LuPanelRightOpen,
} from "react-icons/lu"
import { useAccount } from "wagmi"

import { localSeasonEnabled, seasonNetwork } from "@/config/local-season"
import {
  seasonLabel,
  seasonPhases,
  seasonStart,
} from "@/lib/participation/season-preview"
import { formatShortMonth } from "@/lib/utils/time"
import { LoopsMarkee } from "@/components/loops/loops-markee"

import { useCardMotion } from "./card-motion-preview"
import { LatestActivity } from "./latest-activity"
import { useOptionalSeasonPreview } from "./season-context"
import { SeasonPoints, showSidebarAnnouncement } from "./season-points"
import { SeasonPointsValue } from "./season-points-value"

type ToggleProps = { open: boolean; onToggle: () => void }

const ContractSidebar = localSeasonEnabled
  ? dynamic(
      () =>
        import("./local-season-sidebar").then((mod) => mod.LocalSeasonSidebar),
      { ssr: false }
    )
  : null

export function SeasonSummary({ open, onToggle }: ToggleProps) {
  const preview = useOptionalSeasonPreview()
  const { isConnected } = useAccount()
  const announced = preview && showSidebarAnnouncement(preview.state.phase)
  const showScore = isConnected && preview?.state.registered && !announced
  return (
    <button
      type="button"
      className="p-season-summary p-surface"
      aria-expanded={open}
      aria-controls="participation-right-side"
      onClick={onToggle}
    >
      {ContractSidebar ? (
        <ContractSidebar summary />
      ) : !preview ? (
        <strong>Activity</strong>
      ) : showScore ? (
        <>
          <SeasonPointsValue as="span" value={preview.score.total} />
          <span>Preview</span>
          <span>
            {preview.rank == null
              ? "Unranked"
              : `Rank ${preview.rank}/${preview.entries}`}
          </span>
        </>
      ) : (
        <>
          <strong>{seasonLabel}</strong>
          <span>
            {announced
              ? `Upcoming ${formatShortMonth(seasonStart)}`
              : seasonPhases[preview.state.phase].label}
          </span>
        </>
      )}
      <LuChevronDown aria-hidden="true" />
    </button>
  )
}

export function RightSideToggle({ open, onToggle }: ToggleProps) {
  return (
    <button
      type="button"
      className="p-icon-button p-right-side-toggle"
      aria-label={open ? "Hide right side" : "Show right side"}
      aria-controls="participation-right-side"
      aria-expanded={open}
      data-state={open ? "open" : "closed"}
      title={open ? "Hide right side" : "Show right side"}
      onClick={onToggle}
    >
      {open ? (
        <LuPanelRightClose aria-hidden="true" />
      ) : (
        <LuPanelRightOpen aria-hidden="true" />
      )}
    </button>
  )
}

export function RightSide({
  stacked = false,
  onOpenMarkee,
}: {
  stacked?: boolean
  onOpenMarkee: () => void
}) {
  const { mode, reducedMotion } = useCardMotion()
  const motionEnabled = mode !== "off" && !reducedMotion
  const isPresent = useIsPresent()
  const panel = useRef<HTMLElement>(null)

  useEffect(() => {
    if (panel.current) panel.current.inert = !isPresent
  }, [isPresent])

  return (
    <motion.aside
      ref={panel}
      data-stacked={stacked || undefined}
      id="participation-right-side"
      className="p-rail p-right-side"
      aria-hidden={!isPresent}
      aria-label={`${
        localSeasonEnabled ? seasonNetwork : "Participation"
      }, Markee and latest activity`}
      initial={
        motionEnabled
          ? {
              opacity: 0,
              x: stacked ? 0 : 12,
              y: stacked ? -6 : 0,
              height: stacked ? 0 : "auto",
              marginBottom: 0,
            }
          : false
      }
      animate={{
        opacity: 1,
        x: 0,
        y: 0,
        height: "auto",
        marginBottom: stacked ? 24 : 0,
      }}
      exit={{
        opacity: 0,
        x: motionEnabled && !stacked ? 12 : 0,
        y: motionEnabled && stacked ? -6 : 0,
        height: stacked ? 0 : "auto",
        marginBottom: 0,
      }}
      transition={{
        duration: motionEnabled ? 0.24 : 0,
        ease: [0.22, 1, 0.36, 1],
      }}
    >
      {ContractSidebar ? <ContractSidebar /> : <SeasonPoints compact />}
      <section
        className="flex items-center justify-center"
        aria-label="Markee sponsored message"
      >
        <LoopsMarkee onOpen={onOpenMarkee} />
      </section>
      <LatestActivity />
    </motion.aside>
  )
}
