"use client"

import { useEffect, useReducer, useRef, useState, type MouseEvent } from "react"
import Link from "next/link"
import {
  LuArrowLeft,
  LuArrowRight,
  LuFlaskConical,
  LuHelpCircle,
  LuRotateCcw,
} from "react-icons/lu"

import {
  initialPractice,
  practicePool,
  practiceReducer,
  practiceReward,
  practiceStreakTarget,
  type PracticeAction,
  type PracticeState,
} from "@/lib/participation/loop-practice"
import MagicBento from "@/components/ui/magic-bento"

import { useCardMotion } from "./card-motion-preview"
import {
  claimConfirmationMs,
  ClaimedLoopAction,
  LoopCardLayout,
  LoopClaimLayout,
  LoopCountdownAction,
  type LoopCardPart,
} from "./loop-card-layout"

type Topic = LoopCardPart | "eligibility" | "action"
const pausedClock = "12:00:00"

function cardExplanations({
  loopers,
  share,
}: ReturnType<typeof practiceReward>) {
  return {
    logo: {
      side: "left",
      title: "Meet your Loop",
      text: "This Loop shares rewards daily. Hover or tap to explore the card, or select Register to practice without a wallet.",
    },
    eligibility: {
      side: "right",
      title: "How to qualify",
      text: "For live Loops, connect your wallet and check the requirements here. RWAGMI also asks for the address of a token you created.",
    },
    rewards: {
      side: "left",
      title: "Daily rewards",
      text: `The whole Loop shares an estimated ${practicePool} tokens each day. Your claim button shows your individual share.`,
    },
    loopers: {
      side: "right",
      title: "Your share",
      text: `${loopers} Loopers share ${practicePool} tokens this period. That’s ${share} tokens each. More Loopers means a smaller share.`,
    },
  } as const
}

function actionExplanation({ phase, streak }: PracticeState, share: string) {
  switch (phase) {
    case "ready":
      return {
        side: "right",
        title: "Start with Register",
        text: "Your practice wallet is eligible. Register now to claim when the next period opens.",
      }
    case "registered":
      return {
        side: "right",
        title: "You’re registered!",
        text: "The timer shows how long until you can claim. Time is paused here. Select Next period to move ahead.",
      }
    case "claimable":
      return {
        side: "left",
        title: "Your claim is ready!",
        text: `Claiming ${share} tokens automatically registers you for the next claim period.`,
        alternative: "Miss this period and you’ll need to register again.",
      }
    case "claimed": {
      const target = practiceStreakTarget(streak)
      const remaining = target ? target - streak : 0
      return {
        side: "left",
        title:
          target && remaining
            ? `Build a ${target}-claim streak`
            : `${streak}-claim streak`,
        target,
        text: remaining
          ? `You’re registered for the next period. ${
              remaining === 1
                ? "One more claim to go."
                : `Claim in each of the next ${remaining} periods to reach this milestone.`
            }`
          : "You’re registered for the next period. Keep claiming each period to extend your streak.",
      }
    }
    case "missed":
      return {
        side: "right",
        title: "You missed a claim",
        text: "This Loop’s streak resets when you miss a period. Register again to claim in the next one.",
      }
  }
}

export function LoopPractice() {
  const [state, dispatch] = useReducer(practiceReducer, initialPractice)
  const [topic, setTopic] = useState<Topic>("logo")
  const [justClaimed, setJustClaimed] = useState(false)
  const { mode, reducedMotion } = useCardMotion()
  const actionButton = useRef<HTMLButtonElement>(null)
  const nextButton = useRef<HTMLButtonElement>(null)
  const followStep = useRef(false)
  const waiting = state.phase === "registered" || state.phase === "claimed"
  const claimable = state.phase === "claimable"
  const reward = practiceReward(state.period)
  const explanations = cardExplanations(reward)
  const tip =
    topic === "action"
      ? actionExplanation(state, reward.share)
      : explanations[topic]

  useEffect(() => {
    if (!justClaimed) return
    const timer = window.setTimeout(
      () => setJustClaimed(false),
      claimConfirmationMs
    )
    return () => window.clearTimeout(timer)
  }, [justClaimed])

  useEffect(() => {
    if (!followStep.current) return
    followStep.current = false
    const button = waiting ? nextButton.current : actionButton.current
    button?.focus({ preventScroll: true })
  }, [state, waiting])

  function step(event: MouseEvent<HTMLButtonElement>, command: PracticeAction) {
    // The same control changes from Next period to Miss this period.
    if (command === "miss" && event.detail > 1) return
    followStep.current = event.detail === 0 && command !== "restart"
    setJustClaimed(command === "claim")
    setTopic(command === "restart" ? "logo" : "action")
    dispatch(command)
  }

  function inspect(part: Topic) {
    return {
      onPointerEnter: () => setTopic(part),
      onFocus: () => setTopic(part),
      "data-highlighted": topic === part || undefined,
    }
  }

  function renderHint(part: LoopCardPart) {
    return (
      <button
        type="button"
        className="p-practice-target"
        aria-label={explanations[part].title}
        {...inspect(part)}
        onClick={() => setTopic(part)}
      />
    )
  }

  return (
    <section
      className="p-practice"
      aria-label="How Loops Work. Practice only, no wallet or real rewards."
      data-motion={(mode !== "off" && !reducedMotion) || undefined}
    >
      <div className="p-practice-stage">
        <MagicBento className="p-practice-card">
          <LoopCardLayout
            title="Gyralis Loop"
            artwork="/images/img_2.png"
            logo="/gyralis-logo.svg"
            renderHint={renderHint}
            help={
              <button
                type="button"
                className="p-mini-loop-help"
                aria-label="How to access Gyralis Loop"
                {...inspect("eligibility")}
                onClick={() => setTopic("eligibility")}
              >
                <LuHelpCircle aria-hidden="true" />
              </button>
            }
          >
            <LoopClaimLayout
              reward={{ value: String(practicePool), symbol: "tokens" }}
              registeredCount={reward.loopers}
              renderHint={renderHint}
            >
              {waiting ? (
                <div className="p-practice-wait">
                  {state.phase === "claimed" ? (
                    <ClaimedLoopAction
                      timing={pausedClock}
                      justClaimed={justClaimed}
                      confirmationLabel="Claimed!"
                    />
                  ) : (
                    <LoopCountdownAction
                      timing={pausedClock}
                      label="Claim opens in"
                    />
                  )}
                  <button
                    type="button"
                    className="p-practice-target"
                    aria-label="Explain the claim timer"
                    {...inspect("action")}
                    onClick={() => setTopic("action")}
                  />
                </div>
              ) : (
                <button
                  type="button"
                  ref={actionButton}
                  className="p-button"
                  {...inspect("action")}
                  onClick={(event) =>
                    step(event, claimable ? "claim" : "register")
                  }
                >
                  {claimable ? `Claim ${reward.share} tokens` : "Register"}
                </button>
              )}
            </LoopClaimLayout>
          </LoopCardLayout>
        </MagicBento>

        <div
          className="p-practice-tip"
          data-side={tip.side}
          data-topic={topic}
          aria-live="polite"
          aria-atomic="true"
        >
          <div key={tip.title}>
            <h3>{tip.title}</h3>
            {"target" in tip && tip.target && (
              <div
                className="p-practice-streak"
                role="progressbar"
                aria-label="Consecutive claims toward the streak milestone"
                aria-valuemin={0}
                aria-valuenow={state.streak}
                aria-valuemax={tip.target}
              >
                <span
                  className="p-season-streak-day-bar"
                  style={{
                    gridTemplateColumns: `repeat(${tip.target}, minmax(0, 1fr))`,
                    width: tip.target * 14,
                    gap: tip.target > 14 ? 2 : 4,
                  }}
                >
                  {Array.from({ length: tip.target }, (_, index) => (
                    <span
                      key={index}
                      className={`p-season-streak-pill${
                        index < state.streak ? " is-filled" : ""
                      }`}
                    />
                  ))}
                </span>
                {state.streak} / {tip.target}
              </div>
            )}
            <p>{tip.text}</p>
            {"alternative" in tip && <p>{tip.alternative}</p>}
          </div>
        </div>

        {state.previous && (
          <button
            type="button"
            className="p-practice-back"
            onClick={(event) => step(event, "back")}
          >
            <LuArrowLeft aria-hidden="true" /> Back
          </button>
        )}
        {(waiting || claimable) && (
          <button
            type="button"
            ref={nextButton}
            className="p-practice-next"
            data-miss={claimable || undefined}
            onClick={(event) => step(event, claimable ? "miss" : "advance")}
          >
            {claimable ? "Miss this period" : "Next period"}{" "}
            <LuArrowRight aria-hidden="true" />
          </button>
        )}
        <div className="p-practice-tools">
          <span>
            <LuFlaskConical aria-hidden="true" /> Test mode
          </span>
          <span>Period {state.period}</span>
          <button type="button" onClick={(event) => step(event, "restart")}>
            <LuRotateCcw aria-hidden="true" /> Restart
          </button>
        </div>
      </div>
      {state.claims > 0 && (
        <Link href="/loops" className="p-text-link">
          Explore live Loops <LuArrowRight aria-hidden="true" />
        </Link>
      )}
    </section>
  )
}
