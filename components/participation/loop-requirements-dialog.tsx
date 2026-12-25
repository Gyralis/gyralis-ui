"use client"

import { useCallback, useRef, useState, type ReactNode } from "react"
import Image from "next/image"
import { useConnectModal } from "@rainbow-me/rainbowkit"
import { LuExternalLink } from "react-icons/lu"
import { useAccount } from "wagmi"

import { LoopRequirementsContext } from "@/lib/hooks/loops/use-loop-requirements"
import {
  loopRequirements,
  passportRequirement,
  requirementsView,
  type RequirementsTarget,
} from "@/lib/loops/loop-requirements"
import { loopArtwork, loopLogo } from "@/lib/participation/loop-artwork"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { InfoNotice } from "@/components/ui/info-notice"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { IdentityHubDrawer } from "@/components/identity-hub/identity-hub-drawer"
import { RwagmiTokenEligibility } from "@/components/loops/rwagmi-token-eligibility"

import { GardensCommunitySettings } from "./gardens-community-settings"
import { LoopArtworkImage } from "./loop-artwork-image"

export function LoopRequirementsProvider({
  children,
  passportMinScore,
}: {
  children: ReactNode
  passportMinScore: number
}) {
  const { chainId, isConnected } = useAccount()
  const { openConnectModal } = useConnectModal()
  const [target, setTarget] = useState<RequirementsTarget | null>(null)
  const [selectedId, setSelectedId] = useState<number>()
  const [setup, setSetup] = useState(false)
  const trigger = useRef<HTMLElement | null>(null)
  const connectOnClose = useRef(false)
  const title = useRef<HTMLHeadingElement>(null)
  const open = useCallback((next: RequirementsTarget, opener?: HTMLElement) => {
    // A notification may disappear before the guide closes. Return to its card.
    trigger.current =
      opener ??
      (next === "all"
        ? null
        : document.querySelector<HTMLElement>(
            `#loop-card-${next.id} .p-mini-loop-help`
          ))
    setTarget(next)
    setSelectedId(undefined)
    setSetup(false)
  }, [])

  const view = target && requirementsView(target, chainId, selectedId)
  const close = () => setTarget(null)
  const showForm =
    setup && view?.loop.eligibilityProvider === "rwagmi" && isConnected
  const connect = () => {
    connectOnClose.current = true
    close()
  }

  return (
    <LoopRequirementsContext.Provider value={open}>
      {children}
      <Dialog
        open={Boolean(view)}
        onOpenChange={(visible) => {
          if (!visible) close()
        }}
      >
        <DialogContent
          className={`participation-theme participation-dialog p-requirements-dialog${
            showForm ? " is-setup" : ""
          }`}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            title.current?.focus({ preventScroll: true })
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            trigger.current?.focus({ preventScroll: true })
            if (connectOnClose.current) {
              connectOnClose.current = false
              openConnectModal?.()
            }
          }}
        >
          {showForm ? (
            <RwagmiTokenEligibility variant="form" compact onDone={close} />
          ) : (
            view && (
              <LoopRequirementsGuide
                view={view}
                title={title}
                passportMinScore={passportMinScore}
                setSelectedId={setSelectedId}
                onSetup={() => setSetup(true)}
                onConnect={openConnectModal && connect}
                close={close}
              />
            )
          )}
        </DialogContent>
      </Dialog>
    </LoopRequirementsContext.Provider>
  )
}

export function LoopRequirementsGuide({
  view: { loop, tabs },
  title,
  passportMinScore,
  setSelectedId,
  onSetup,
  onConnect,
  close,
}: {
  view: NonNullable<ReturnType<typeof requirementsView>>
  title: React.Ref<HTMLHeadingElement>
  passportMinScore: number
  setSelectedId: (id: number) => void
  onSetup: () => void
  onConnect?: () => void
  close: () => void
}) {
  const { isConnected, address } = useAccount()
  const guide = loopRequirements(loop)
  const details = (
    <div className="p-requirements-details">
      <DialogDescription>{guide.summary}</DialogDescription>
      <div>
        <h3>How to enter this Loop</h3>
        <ol>
          {guide.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </div>
      <InfoNotice>
        {passportRequirement(passportMinScore)}{" "}
        <IdentityHubDrawer trigger="text" />
      </InfoNotice>
      {loop.gardensCommunity === "any" ? (
        <GardensCommunitySettings
          key={address ?? "disconnected"}
          wallet={isConnected ? address : undefined}
          onConnect={onConnect}
        />
      ) : guide.action ? (
        <a
          className="p-button"
          href={guide.action.href}
          target="_blank"
          rel="noopener noreferrer"
        >
          {guide.action.label} <LuExternalLink aria-hidden="true" />
        </a>
      ) : (
        <button className="p-button" type="button" onClick={close}>
          Got it
        </button>
      )}
      {loop.eligibilityProvider === "rwagmi" && (
        <p className="p-requirements-setup">
          Already launched a token?{" "}
          <button
            type="button"
            disabled={!isConnected && !onConnect}
            onClick={() => {
              if (isConnected) onSetup()
              else onConnect?.()
            }}
          >
            {isConnected ? "Set up RWAGMI" : "Connect wallet"}
          </button>
        </p>
      )}
    </div>
  )

  return (
    <>
      <div className="p-requirements-banner">
        <div className="s-game-dialog-art">
          <LoopArtworkImage
            artwork={"artwork" in loop ? loop.artwork : loopArtwork(loop)}
            banner
          />
        </div>
        <Image
          className="p-requirements-logo"
          src={"logo" in loop ? loop.logo : loopLogo(loop)}
          width={48}
          height={48}
          alt=""
        />
        <DialogTitle ref={title} tabIndex={-1}>
          {loop.title}
          <span className="sr-only"> requirements</span>
        </DialogTitle>
      </div>
      {tabs.length > 1 ? (
        <Tabs
          value={String(loop.id)}
          onValueChange={(value) => setSelectedId(Number(value))}
        >
          <TabsList
            aria-label="Loop requirements"
            className="p-requirements-tabs"
          >
            {tabs.map((item) => (
              <TabsTrigger
                key={item.id}
                value={String(item.id)}
                aria-label={item.title}
              >
                {loopRequirements(item).tab}
              </TabsTrigger>
            ))}
          </TabsList>
          {tabs.map((item) => (
            <TabsContent key={item.id} value={String(item.id)} className="mt-0">
              {item.id === loop.id && details}
            </TabsContent>
          ))}
        </Tabs>
      ) : (
        details
      )}
    </>
  )
}
