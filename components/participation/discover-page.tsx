"use client"

import { Suspense, useEffect, useRef, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { LoopCardsData } from "@/data/loops-data"
import { LuArrowRight, LuChevronLeft, LuChevronRight } from "react-icons/lu"

import { gameView, seasonGames } from "@/lib/participation/season-games"
import { canScore } from "@/lib/participation/season-preview"
import { formatShortMonth } from "@/lib/utils/time"
import MagicBento from "@/components/ui/magic-bento"

import { useCardMotion } from "./card-motion-preview"
import { LoopCardLayout } from "./loop-card-layout"
import { LoopAccessHelp, LoopOpportunityCard } from "./loop-directory"
import { LoopPractice } from "./loop-practice"
import {
  useClearParticipationSearch,
  useParticipationSearch,
} from "./participation-shell"
import {
  EmptyState,
  FilterTabs,
  ProgressBar,
  SectionTitle,
} from "./participation-ui"
import { useOptionalSeasonPreview } from "./season-context"
import { SeasonGameDescription, SeasonGameTitle } from "./season-game-labels"
import { SeasonPageHeader } from "./season-panels"
import { SeasonPointsValue } from "./season-points-value"
import { LoopReminder, upcomingLoops } from "./upcoming-loop-alerts"

function UpcomingLoopCard({ loop }: { loop: (typeof upcomingLoops)[number] }) {
  return (
    <LoopCardLayout
      title={loop.title}
      artwork={loop.artwork}
      logo={loop.logo}
      compact={{
        reward: (
          <dl className="p-loop-claim-metrics p-upcoming-loop-details">
            <div>
              <dt>Rewards</dt>
              <dd>{loop.rewards}</dd>
            </div>
            <div>
              <dt>Release date</dt>
              <dd>
                <time dateTime={loop.releaseMonth}>
                  {formatShortMonth(loop.releaseMonth)}
                </time>
              </dd>
            </div>
          </dl>
        ),
      }}
    >
      <div className="p-loop-alert-controls">
        <LoopAccessHelp loop={loop} />
        <LoopReminder loop={loop} />
      </div>
    </LoopCardLayout>
  )
}

const ecosystems = [
  {
    name: "Gnosis",
    image: "/icons/NetworkGnosis.svg",
    type: "Network",
    match: "Gnosis",
  },
  {
    name: "Base",
    image: "/icons/NetworkBaseTest.svg",
    type: "Network",
    match: "Base",
  },
  {
    name: "1Hive",
    image: "/1Hive-logo.png",
    type: "Community",
    match: "1Hive",
  },
  {
    name: "Blockscout",
    image: "/blockscout-logo.png",
    type: "Protocol",
    match: "Blockscout",
  },
  {
    name: "RWAGMI",
    image: "/rwagmi-logo.png",
    type: "Protocol",
    match: "RWAGMI",
  },
]

function EcosystemCarousel({
  items,
  onSelect,
}: {
  items: typeof ecosystems
  onSelect: (match: string) => void
}) {
  const viewport = useRef<HTMLDivElement>(null)
  const [canGoBack, setCanGoBack] = useState(false)
  const [canGoForward, setCanGoForward] = useState(false)
  const { mode, reducedMotion } = useCardMotion()

  useEffect(() => {
    const row = viewport.current
    if (!row) return
    const updateArrows = () => {
      setCanGoBack(row.scrollLeft > 1)
      setCanGoForward(row.scrollWidth - row.clientWidth - row.scrollLeft > 1)
    }
    row.scrollLeft = 0
    updateArrows()
    const observer = new ResizeObserver(updateArrows)
    observer.observe(row)
    row.addEventListener("scroll", updateArrows, { passive: true })
    return () => {
      row.removeEventListener("scroll", updateArrows)
      observer.disconnect()
    }
  }, [items.length])

  function move(direction: -1 | 1) {
    const row = viewport.current
    // The second card starts one full card width plus the grid gap from zero.
    const step = row?.querySelector<HTMLElement>(
      ".p-ecosystem:nth-child(2)"
    )?.offsetLeft
    if (!row || !step) return
    row.scrollBy({
      left: direction * step,
      behavior: reducedMotion || mode === "off" ? "auto" : "smooth",
    })
  }

  return (
    <section className="p-ecosystems" aria-label="Explore ecosystems">
      <SectionTitle title="Explore ecosystems" />
      <div className="p-ecosystem-carousel">
        <button
          type="button"
          className="p-ecosystem-arrow"
          aria-label="Previous ecosystem"
          disabled={!canGoBack}
          onClick={() => move(-1)}
        >
          <LuChevronLeft aria-hidden="true" />
        </button>
        <div className="p-ecosystem-viewport" ref={viewport}>
          <MagicBento className="p-ecosystem-grid">
            {items.map((item) => (
              <button
                type="button"
                key={item.name}
                className="p-ecosystem p-surface"
                data-magic-bento-card=""
                onClick={() => onSelect(item.match)}
              >
                <Image src={item.image} width={34} height={34} alt="" />
                <span>
                  <strong>{item.name}</strong>
                  <small>{item.type}</small>
                </span>
                <LuArrowRight />
              </button>
            ))}
          </MagicBento>
        </div>
        <button
          type="button"
          className="p-ecosystem-arrow"
          aria-label="Next ecosystem"
          disabled={!canGoForward}
          onClick={() => move(1)}
        >
          <LuChevronRight aria-hidden="true" />
        </button>
      </div>
    </section>
  )
}

function DiscoverContent() {
  const state = useOptionalSeasonPreview()?.state
  const [tab, setTab] = useState("For You")
  const [ecosystem, setEcosystem] = useState<string | null>(null)
  const inputSearch = useParticipationSearch()
  const clearSearch = useClearParticipationSearch()
  const search = inputSearch.trim().toLowerCase()
  useEffect(() => {
    if (search) setEcosystem(null)
  }, [search])
  const matches = (text: string) =>
    !search || text.toLowerCase().includes(search)
  const loops = LoopCardsData.filter(
    (loop) =>
      loop.enabled &&
      matches(
        `${loop.title} ${loop.by} ${loop.chainName} ${loop.description}`
      ) &&
      (!ecosystem ||
        `${loop.title} ${loop.by} ${loop.chainName}`.includes(ecosystem))
  )
  const activeLoops = [...loops].sort(
    (a, b) => [3, 4, 6, 9].indexOf(a.id) - [3, 4, 6, 9].indexOf(b.id)
  )
  const upcoming = upcomingLoops.filter((loop) =>
    matches(
      `Upcoming Loops ${loop.title} ${formatShortMonth(loop.releaseMonth)}`
    )
  )
  const games = seasonGames.filter((game) =>
    matches(`${game.title} ${game.type} ${game.description}`)
  )
  const eco = ecosystems.filter((item) => matches(`${item.name} ${item.type}`))
  const showForYou = tab === "For You" && !search && !ecosystem
  const showPractice = tab === "How it works" && !search
  const showLoops = tab === "For You" || (tab === "How it works" && !!search)
  const showUpcoming = tab === "Upcoming" || (tab === "For You" && !ecosystem)
  const showGames = ["For You", "Season Games"].includes(tab)
  const showEcosystems = ["For You", "Ecosystems"].includes(tab) && !ecosystem
  const noResults =
    !showPractice &&
    !(showLoops && activeLoops.length) &&
    !(showUpcoming && upcoming.length) &&
    !(showGames && games.length) &&
    !(showEcosystems && eco.length)
  return (
    <>
      <SeasonPageHeader
        title="Explore"
        description="Explore Loops, games and the Gyralis ecosystem."
      />
      <FilterTabs
        items={[
          "For You",
          "How it works",
          "Upcoming",
          "Season Games",
          "Ecosystems",
        ]}
        counts={{ Upcoming: upcomingLoops.length }}
        value={tab}
        onChange={(value) => {
          setTab(value)
          setEcosystem(null)
        }}
        label="Discover categories"
      />
      {search && <p className="p-muted">Search results for “{inputSearch}”</p>}
      {showPractice && <LoopPractice />}
      {ecosystem && (
        <div className="p-section-title">
          <h2>
            {ecosystems.find((item) => item.match === ecosystem)?.name}{" "}
            opportunities
          </h2>
          <button className="p-text-link" onClick={() => setEcosystem(null)}>
            All ecosystems <LuArrowRight />
          </button>
        </div>
      )}
      {showLoops && activeLoops.length > 0 && (
        <section>
          <SectionTitle title={showForYou ? "Active Loops" : "Explore Loops"} />
          <MagicBento className="p-loop-grid">
            {(showForYou ? activeLoops.slice(0, 3) : activeLoops).map(
              (loop) => (
                <LoopOpportunityCard
                  key={loop.id}
                  loop={loop}
                  compact
                  showRewardLabel={tab !== "For You"}
                  demoStatus={
                    showForYou && state
                      ? state.loops.find((item) => item.id === loop.id)
                          ?.claimedToday
                        ? "Claimed in Season preview"
                        : "View live claim state"
                      : undefined
                  }
                />
              )
            )}
          </MagicBento>
        </section>
      )}
      {showUpcoming && upcoming.length > 0 && (
        <section>
          <SectionTitle title="Upcoming Loops" />
          <MagicBento className="p-loop-grid">
            {upcoming.map((loop) => (
              <UpcomingLoopCard key={loop.title} loop={loop} />
            ))}
          </MagicBento>
        </section>
      )}
      {showGames && games.length > 0 && (
        <section>
          <SectionTitle title="Season Games" />
          <MagicBento className="p-featured-grid">
            {games
              .slice(0, tab === "Season Games" ? games.length : 2)
              .map((game) => {
                const view = state ? gameView(game, state) : null
                return (
                  <Link
                    className="p-featured-card p-surface"
                    data-magic-bento-card=""
                    data-season-inactive={
                      (state && !canScore(state.phase)) || undefined
                    }
                    key={game.id}
                    href={`/games?game=${game.id}`}
                  >
                    <Image
                      className="s-featured-game-art"
                      src={game.art}
                      width={1254}
                      height={1254}
                      sizes="150px"
                      alt=""
                    />
                    <div>
                      <h3>
                        <SeasonGameTitle game={game} />
                      </h3>
                      <p>
                        <SeasonGameDescription game={game} />
                      </p>
                      <div className="p-featured-game-reward">
                        <SeasonPointsValue
                          value={game.bonus}
                          size="sm"
                          showPlus
                        />
                        <span className="p-caption">
                          {game.id === "race"
                            ? "reserved · Gardens Race"
                            : game.id === "weekend"
                            ? "extra per Sunday claim"
                            : "bonus once"}
                        </span>
                      </div>
                      {view &&
                        (view.target > 0 ? (
                          <ProgressBar
                            value={(view.progress / view.target) * 100}
                            label={`${game.title} progress`}
                          />
                        ) : (
                          <small className="p-caption">{view.status}</small>
                        ))}
                    </div>
                    <LuArrowRight />
                  </Link>
                )
              })}
          </MagicBento>
        </section>
      )}
      {showEcosystems && eco.length > 0 && (
        <EcosystemCarousel
          items={eco}
          onSelect={(match) => {
            setEcosystem(match)
            setTab("For You")
          }}
        />
      )}
      {noResults && tab === "Upcoming" ? (
        <EmptyState
          title="No matching upcoming Loops"
          description="Try another Loop name or clear your search."
          onReset={clearSearch}
        />
      ) : (
        noResults && (
          <EmptyState
            title="Nothing in this orbit yet"
            description="Try a different category or search for a Loop, Season Game, or ecosystem."
            onReset={() => {
              clearSearch()
              setTab("For You")
              setEcosystem(null)
            }}
          />
        )
      )}
    </>
  )
}

export function DiscoverPage() {
  return (
    <Suspense fallback={<p className="p-muted">Loading Explore…</p>}>
      <DiscoverContent />
    </Suspense>
  )
}
