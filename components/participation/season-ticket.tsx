import type { ReactNode } from "react"
import Image from "next/image"
import { LuTrophy } from "react-icons/lu"

export function TicketBarcode() {
  return (
    <div className="s-ticket-days" aria-hidden="true">
      {Array.from({ length: 30 }, (_, i) => (
        <span key={i} />
      ))}
    </div>
  )
}

export function SeasonTicket({
  edition,
  registered,
  startsAt,
  prizePool,
  fee,
  markers,
  title,
  description,
  pageHeader,
  entryAction,
  children,
}: {
  edition: string
  registered: boolean
  startsAt?: Date
  prizePool: { value: string; label?: string; token?: string }
  fee?: { value: string; token: string }
  markers: ReactNode
  title: string
  description: ReactNode
  pageHeader?: boolean
  entryAction?: ReactNode
  children: ReactNode
}) {
  const Heading = pageHeader ? "h1" : "h2"
  return (
    <div className="s-ticket">
      <div className="s-ticket-stub" data-registered={registered}>
        <Image
          src="/images/season-stub.png"
          alt=""
          fill
          sizes="(max-width: 680px) 100vw, 250px"
          priority
        />
        {markers}
        <div className="s-ticket-details">
          <div className="s-ticket-field">
            <span>
              Season
              {entryAction && (
                <span className="s-ticket-edition">Beta Edition</span>
              )}
            </span>
            <strong>{edition}</strong>
          </div>
          <div className="s-ticket-field">
            <span>Entry</span>
            {fee ? (
              <strong
                className="items-baseline"
                aria-label={`${fee.value} ${fee.token}`}
              >
                {fee.value}
                <span className="ml-1 normal-case">{fee.token}</span>
              </strong>
            ) : (
              <strong>TBA</strong>
            )}
          </div>
          {entryAction ? (
            <div className="s-ticket-action">{entryAction}</div>
          ) : (
            <small>GYR - {edition} BETA EDITION</small>
          )}
        </div>
      </div>
      <div className="s-ticket-body">
        <Image
          src="/images/season-ribbon.png"
          alt=""
          fill
          sizes="(max-width: 680px) 100vw, (max-width: 1250px) 78vw, 840px"
          priority
        />
        <div className="s-season-header-copy">
          <Image src="/gyralis-logo.svg" width={52} height={46} alt="" />
          <div className="s-ticket-title">
            <Heading>{title}</Heading>
          </div>
          <p>{description}</p>
          <div className="s-header-actions">{children}</div>
        </div>
        <div className="s-hero-metrics">
          <div>
            <strong>
              <LuTrophy aria-hidden="true" />
              {!prizePool.label && <span className="sr-only">Prize pool </span>}
              {prizePool.value}
              {prizePool.token && <span> {prizePool.token}</span>}
            </strong>
            {prizePool.label && <small>{prizePool.label}</small>}
          </div>
          <div>
            <strong>
              {startsAt ? (
                <time dateTime={startsAt.toISOString().slice(0, 7)}>
                  {startsAt.toLocaleDateString("en-US", {
                    month: "long",
                    year: "numeric",
                    timeZone: "UTC",
                  })}
                </time>
              ) : (
                "Dates pending"
              )}
            </strong>
          </div>
        </div>
      </div>
    </div>
  )
}

export function RegistrationStatus({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <div className="s-registration-status">
      <strong>{label}</strong>
      {children}
    </div>
  )
}
