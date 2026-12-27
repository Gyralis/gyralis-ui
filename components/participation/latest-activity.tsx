"use client"

import { useEffect, useRef, useState, type CSSProperties } from "react"
import Image from "next/image"
import { usePathname } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { LuCheckCircle2 } from "react-icons/lu"
import { useAccount } from "wagmi"

import {
  activityEventKey,
  visibleActivityItems,
} from "@/lib/activity/activity-data"
import { latestActivityQueryOptions } from "@/lib/activity/latest-activity-query"
import {
  formatTokenAmount,
  TOKEN_AMOUNT_FORMATS,
} from "@/lib/utils/token-amount"
import { InfoNotice } from "@/components/ui/info-notice"
import { InfoTooltip } from "@/components/ui/info-tooltip"

import { useCardMotion } from "./card-motion-preview"

const initialActivityCount = 5

function relativeTime(date: Date, now: Date) {
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60000)
  if (minutes < 1) return "Just now"
  if (minutes < 60) return `${minutes} min ago`
  const midnight = new Date(now)
  midnight.setHours(0, 0, 0, 0)
  if (date >= midnight) return `${Math.floor(minutes / 60)} hr ago`
  midnight.setDate(midnight.getDate() - 1)
  if (date >= midnight) return "Yesterday"
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  })
}

export function LatestActivity() {
  const { address, isConnected, isReconnecting } = useAccount()
  if (!isConnected || isReconnecting || !address) return null

  const wallet = address.toLowerCase()
  return <WalletActivity key={wallet} wallet={wallet} />
}

function WalletActivity({ wallet }: { wallet: string }) {
  const pathname = usePathname()
  const previousPath = useRef(pathname)
  const activity = useQuery(latestActivityQueryOptions(wallet))
  const { isStale, refetch } = activity
  useEffect(() => {
    // The sidebar stays mounted across pages. Expiry alone must not start a poll.
    if (previousPath.current === pathname) return
    previousPath.current = pathname
    if (isStale) void refetch({ cancelRefetch: false })
  }, [pathname, isStale, refetch])

  const motion = useCardMotion()
  const items = visibleActivityItems(activity.data?.items ?? [])
  const [expanded, setExpanded] = useState(false)
  const [now, setNow] = useState(() => new Date())
  const hasItems = items.length > 0
  useEffect(() => {
    if (!hasItems) return
    setNow(new Date())
    const timer = window.setInterval(() => setNow(new Date()), 60000)
    return () => window.clearInterval(timer)
  }, [hasItems])
  const unavailable = activity.data?.unavailableChains.join(" and ")
  const warning = activity.isError
    ? "Couldn’t refresh activity. Showing the last update."
    : unavailable
    ? `Activity on ${unavailable} may be incomplete. Confirmed registrations and claims can still appear.`
    : null

  return (
    <section
      className="p-rail-activity p-latest-activity"
      aria-labelledby="latest-activity-title"
      aria-busy={activity.isPending}
      data-claim-motion={
        motion.mode !== "off" && !motion.reducedMotion ? "" : undefined
      }
    >
      <div className="p-section-title">
        <h2 id="latest-activity-title">Latest Activity</h2>
        {hasItems && warning && (
          <InfoTooltip
            label="Activity history may be incomplete"
            message={warning}
          />
        )}
      </div>
      <>
        {activity.isPending && (
          <p className="p-activity-message" role="status">
            Loading your activity…
          </p>
        )}
        {activity.isError && !activity.data && (
          <p className="p-activity-warning" role="status">
            Couldn’t load activity. Try again later.
          </p>
        )}
        {activity.data && (
          <>
            {!hasItems ? (
              <InfoNotice>
                <strong>No recent activity.</strong> Loop registrations and
                claims will appear here.
              </InfoNotice>
            ) : (
              <>
                <ul id="latest-activity-items" className="p-activity-list">
                  {items
                    .slice(0, expanded ? undefined : initialActivityCount)
                    .map((item, index) => {
                      const date = new Date(item.timestamp * 1000)
                      const timestamp = date.toLocaleString()
                      return (
                        <li
                          key={activityEventKey(item)}
                          style={
                            {
                              "--activity-delay": `${
                                Math.min(index, 6) * 45
                              }ms`,
                            } as CSSProperties
                          }
                          className={
                            item.source === "receipt"
                              ? "p-activity-new-claim"
                              : undefined
                          }
                        >
                          {item.source === "receipt" && (
                            <span className="sr-only" role="status">
                              {item.kind === "registration" ? (
                                `Registration confirmed for ${item.loopName}.`
                              ) : (
                                <>
                                  Claim confirmed for {item.loopName}.{" "}
                                  {formatTokenAmount(
                                    item.amount,
                                    TOKEN_AMOUNT_FORMATS.claim
                                  )}{" "}
                                  {item.tokenSymbol} received.
                                </>
                              )}
                            </span>
                          )}
                          <a
                            className="p-latest-activity-row"
                            href={item.transactionUrl}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={
                              item.kind === "registration"
                                ? `${item.loopName}: registered at ${timestamp}. View transaction`
                                : `${item.loopName}: claimed ${item.amount} ${item.tokenSymbol} at ${timestamp}. View transaction`
                            }
                          >
                            <span
                              className="p-activity-logo"
                              data-activity-kind={item.kind}
                            >
                              <Image
                                src={item.logoSrc}
                                alt=""
                                width={28}
                                height={28}
                              />
                              <LuCheckCircle2 aria-hidden="true" />
                            </span>
                            <span className="p-activity-details">
                              <strong title={item.loopName}>
                                {item.loopName}
                              </strong>
                              <time
                                dateTime={date.toISOString()}
                                title={timestamp}
                              >
                                {relativeTime(date, now)}
                              </time>
                            </span>
                            {item.kind === "registration" ? (
                              <span className="p-activity-badge p-activity-registration">
                                <span className="p-activity-badge-text">
                                  Registered
                                </span>
                              </span>
                            ) : (
                              <span
                                className="p-activity-badge p-activity-amount"
                                title={`${item.amount} ${item.tokenSymbol}`}
                              >
                                <span className="p-activity-badge-text">
                                  Claimed:{" "}
                                  {formatTokenAmount(item.amount, {
                                    ...TOKEN_AMOUNT_FORMATS.claim,
                                  })}{" "}
                                  {item.tokenSymbol}
                                </span>
                              </span>
                            )}
                          </a>
                        </li>
                      )
                    })}
                </ul>
                {items.length > initialActivityCount && (
                  <button
                    type="button"
                    className="p-text-link min-h-11"
                    aria-controls="latest-activity-items"
                    aria-expanded={expanded}
                    onClick={() => setExpanded(!expanded)}
                  >
                    {expanded
                      ? "Show less"
                      : `Show ${items.length - initialActivityCount} more`}
                  </button>
                )}
              </>
            )}
          </>
        )}
      </>
    </section>
  )
}
