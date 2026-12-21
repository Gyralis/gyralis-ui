import Image from "next/image"
import { LuGoal } from "react-icons/lu"

import { claimRace, type SeasonGame } from "@/lib/participation/season-games"

export function SeasonGameTitle({ game }: { game: SeasonGame }) {
  if (game.id !== "race") return <>{game.title}</>

  return (
    <span className="s-race-title">
      <LuGoal aria-hidden="true" />
      {game.title}
    </span>
  )
}

export function SeasonGameDescription({ game }: { game: SeasonGame }) {
  if (game.id !== "race") return <>{game.description}</>

  const { loop } = claimRace

  return (
    <>
      Be one of the first {claimRace.winners} to reach {game.target} claims in
      the upcoming{" "}
      <span
        className="s-race-loop-badge"
        aria-label={`Racing Loop: ${loop.title}`}
        title={`Racing Loop: ${loop.title}`}
      >
        <Image src={loop.logo} alt="" width={18} height={18} />
        <span>{loop.title}</span>
      </span>{" "}
      Loop. No streak required.
    </>
  )
}
