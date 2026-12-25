"use client"

import { useEffect, useLayoutEffect, useRef } from "react"
import type { EIP1193Provider, WalletAdapter } from "@markee_team/sdk"
import { MarkeeModal, MarkeeSign } from "@markee_team/sdk/react"
import { useConnectModal } from "@rainbow-me/rainbowkit"
import { useTheme } from "next-themes"
import { useConfig } from "wagmi"
import { getAccount } from "wagmi/actions"

import { markeeFetch, placement } from "@/lib/markee/client"

// The sign and modal use shadow DOM, so pass the resolved palette to the SDK.
const options = {
  placement,
  fetch: markeeFetch,
  moderation: {
    version: 1,
    rules: { profanity: true, links: true, addresses: true, ens: true },
  },
  theme: {
    mode: "dark",
    fontFamily: "var(--font-sans), Inter, system-ui, sans-serif",
    radius: 16,
    cardRadius: 12,
    controlRadius: 8,
    colors: {
      background: "#0f151b",
      surface: "#141d20",
      text: "#eef4f2",
      muted: "#a0acb8",
      border: "#255442",
      primary: "#1ce783",
      primaryText: "#06180f",
      accent: "#1ce783",
      accentText: "#06180f",
      accentSurface: "#10251f",
      accentSurfaceText: "#70edb0",
      accentBorder: "#1ce783",
      focusRing: "#1ce783",
    },
  },
} as const

const lightTheme = {
  ...options.theme,
  mode: "light",
  colors: {
    ...options.theme.colors,
    background: "#f6f9f8",
    surface: "#ffffff",
    text: "#16212a",
    muted: "#52616d",
    border: "#cfded9",
    accentSurface: "#dcf6e9",
    accentSurfaceText: "#146343",
    accentBorder: "#07945a",
    focusRing: "#067046",
  },
} as const

const darkSignTheme = {
  ...options.theme,
  colors: {
    ...options.theme.colors,
    surface: "#10191f",
    text: "#86efbc",
    accent: "#194536",
    accentText: "#aff5d2",
    accentBorder: "#3da877",
  },
  sign: { hoverBackground: "#10251f", hoverLogo: false },
}

const lightSignTheme = {
  ...lightTheme,
  colors: {
    ...lightTheme.colors,
    text: "#146343",
    accent: "#dcf6e9",
    accentText: "#146343",
  },
  sign: { hoverBackground: "#eaf4ef", hoverLogo: false },
}

export function LoopsMarkee({ onOpen }: { onOpen: () => void }) {
  const container = useRef<HTMLDivElement>(null)
  const { resolvedTheme } = useTheme()
  const signTheme = resolvedTheme === "light" ? lightSignTheme : darkSignTheme

  useEffect(() => {
    const root =
      container.current?.querySelector("[data-markee-sign]")?.shadowRoot
    if (!root || !("adoptedStyleSheets" in root)) return

    // The rail gap already accommodates the price badge. Keep the override
    // in the shadow root so it survives the SDK's periodic content refresh.
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(".sign.has-rate { margin-bottom: 0 }")
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet]
    return () => {
      root.adoptedStyleSheets = root.adoptedStyleSheets.filter(
        (s) => s !== sheet
      )
    }
  }, [])

  return (
    <div ref={container} className="relative mt-[4px] w-full max-w-[339px]">
      <span
        className="pointer-events-none absolute left-3 top-[10px] z-10 text-[11px] leading-none"
        style={{ color: signTheme.colors.muted }}
      >
        Sponsored
      </span>
      <MarkeeSign
        {...options}
        theme={signTheme}
        onOpen={onOpen}
        className="min-h-[104px] rounded-xl shadow-[0_0_18px_rgba(28,231,131,0.09)]"
      />
    </div>
  )
}

function useMarkeeWallet(): WalletAdapter {
  const config = useConfig()
  const { openConnectModal, connectModalOpen } = useConnectModal()
  const pending = useRef<{
    resolve: (provider: EIP1193Provider) => void
    reject: (error: Error) => void
  }>()

  async function getProvider() {
    const { connector, address, isConnected } = getAccount(config)
    if (!isConnected || !connector || !address) return null
    const provider = (await connector.getProvider()) as
      | EIP1193Provider
      | undefined
    if (!provider?.request) return null
    const accounts = await provider.request({ method: "eth_accounts" })
    if (
      !Array.isArray(accounts) ||
      String(accounts[0]).toLowerCase() !== address.toLowerCase()
    ) {
      throw new Error("Select the same account in your wallet and Gyralis.")
    }
    return provider
  }

  // Markee hides its overlay until the host wallet picker resolves or is dismissed.
  useEffect(() => {
    if (connectModalOpen || !pending.current) return
    const { resolve, reject } = pending.current
    pending.current = undefined
    void getProvider().then((provider) => {
      if (provider) resolve(provider)
      else reject(new Error("Wallet connection cancelled."))
    }, reject)
  }, [connectModalOpen])

  useEffect(
    () => () => {
      pending.current?.reject(new Error("Markee closed."))
      pending.current = undefined
    },
    []
  )

  return {
    getProvider,
    connect: () =>
      new Promise((resolve, reject) => {
        if (!openConnectModal || pending.current) {
          reject(new Error("Connect your wallet in Gyralis first."))
          return
        }
        pending.current = { resolve, reject }
        openConnectModal()
      }),
  }
}

// Registered on the shadow root after the SDK's click handler, so the bid
// and pressed state already reflect the SDK's calculation.
function showBidPreset(event: Event) {
  if (!(event.target instanceof Element)) return
  const button = event.target.closest(".amount-presets button")
  const form = button?.closest("#markee-action")
  const amount = form?.querySelector<HTMLInputElement>("#amount")
  const status = form?.querySelector<HTMLElement>("[data-bid-feedback]")
  const boost = form?.querySelector('[data-cmd="preset:boost"]')
  if (!button || !amount || !status || !boost) return

  // When both bids match, the SDK marks only WIN as pressed, even after MIN.
  if (button.matches('[data-cmd="preset:min"]')) {
    status.toggleAttribute(
      "data-same-bid",
      boost.getAttribute("aria-pressed") === "true"
    )
  }
  const label = status.hasAttribute("data-same-bid")
    ? `MIN and ${boost.textContent} both`
    : button.textContent
  status.textContent = `${label} set the bid to ${amount.value} ETHx/mo.`
  return status
}

function compactBidForm(root: ShadowRoot) {
  const form = root.querySelector("#markee-action")
  if (!form) return

  const hint = form.querySelector("#name-hint")
  if (hint?.textContent === "Show people who wrote this.") {
    form
      .querySelector('#name[aria-describedby="name-hint"]')
      ?.removeAttribute("aria-describedby")
    hint.remove()
  }
  const ranking = form.querySelector(".message-stats > .meta")
  if (ranking?.textContent === "Live message ranking") ranking.remove()

  // Only remove duplicate text nodes. The SDK puts separate help buttons
  // in the same containers and can show native ETH instead of ETHx here.
  const balance = form.querySelector("[data-wallet-balance]")?.firstChild
  const runway = form.querySelector(".funding-tools .runway")?.firstChild
  const caption = balance?.nodeValue?.match(/^ETHx Balance (.+)$/)?.[1]
  const deposit = caption && `${caption} ETHx`
  const stats = new Set(
    Array.from(
      form.querySelectorAll(".stats-grid strong"),
      (stat) => stat.textContent
    )
  )
  if (
    balance?.nodeValue === "Paid in ETHx" ||
    (deposit && stats.has(deposit))
  ) {
    balance?.remove()
  }
  if (
    runway?.nodeValue &&
    (runway.nodeValue === deposit || stats.has(runway.nodeValue))
  ) {
    runway.remove()
  }
}

function addBidFeedback(root: ShadowRoot) {
  const amount = root.querySelector<HTMLInputElement>("#markee-action #amount")
  const caption = root.querySelector("#markee-action .funding-caption")
  if (!amount || !caption) return

  const status = document.createElement("div")
  status.className = "meta funding-hint"
  status.dataset.bidFeedback = ""
  status.setAttribute("role", "status")
  status.style.color = "var(--markee-accent-surface-text)"
  caption.after(status)
  amount.addEventListener("input", () => {
    status.textContent = ""
  })
}

function styleBidTooltips(root: ShadowRoot) {
  const presets = root.querySelector(".amount-presets")
  const content = presets?.closest(".content")
  if (!presets || !content) return

  // Keep the SDK's tooltip text and hover/focus triggers. Both tips share
  // the right edge of the group so they open into the scrollable panel.
  root.querySelector("style")?.append(`
    .funding-card .info-tip[data-tip]::after { left: auto; right: 0; }
    .amount-presets { position: relative; }
    .amount-presets button[data-tip] { position: static; }
    .amount-presets button[data-tip]::after {
      inset: auto 0 calc(100% + 8px) auto;
      box-sizing: border-box;
      max-width: min(250px, calc(100vw - 104px));
      padding: 9px 12px;
      border: 1px solid var(--markee-border);
      border-radius: var(--markee-control-radius);
      background: var(--markee-background);
      color: var(--markee-text);
      font-size: 12px;
      line-height: 1.5;
      box-shadow: 0 6px 20px #0006;
    }
    .amount-presets[data-tip-below] button[data-tip]::after {
      inset: calc(100% + 8px) 0 auto auto;
    }
  `)

  const placeTooltip = () => {
    const panel = content.getBoundingClientRect()
    const group = presets.getBoundingClientRect()
    presets.toggleAttribute(
      "data-tip-below",
      group.top - panel.top < panel.bottom - group.bottom
    )
  }
  presets.addEventListener("pointerenter", placeTooltip)
  presets.addEventListener("focusin", placeTooltip)
  content.addEventListener("scroll", placeTooltip, { passive: true })
}

export function LoopsMarkeeModal({ onClose }: { onClose: () => void }) {
  const wallet = useMarkeeWallet()
  const { resolvedTheme } = useTheme()

  useLayoutEffect(() => {
    const root = document.querySelector("[data-markee-modal]")?.shadowRoot
    if (!root) return

    let feedbackTimer: number | undefined
    const onPresetClick = (event: Event) => {
      const status = showBidPreset(event)
      if (!status) return
      window.clearTimeout(feedbackTimer)
      if (!status.hasAttribute("data-same-bid")) {
        feedbackTimer = window.setTimeout(() => {
          status.textContent = ""
        }, 2500)
      }
    }

    // The SDK replaces the contents of the shadow root on each render.
    const updateModal = () => {
      window.clearTimeout(feedbackTimer)
      compactBidForm(root)
      addBidFeedback(root)
      styleBidTooltips(root)
      const list = root.querySelector(".leaderboard-list")
      if (!list) return

      // Align the caption and bid action on one row, even with wrapped text.
      root.querySelector("style")?.append(`
        .leaderboard-entry.winner {
          display: grid;
          grid-template-columns: minmax(0, 1fr) fit-content(44%);
          grid-template-areas: "message rate" "message views" "caption action";
          gap: 4px 12px;
          align-items: center;
        }
        .leaderboard-entry.winner > .grow,
        .leaderboard-entry.winner > .entry-funding { display: contents; }
        .leaderboard-entry.winner .message { grid-area: message; }
        .leaderboard-entry.winner .entry-funding > * { justify-self: end; }
        .leaderboard-entry.winner .entry-funding > .mono { grid-area: rate; }
        .leaderboard-entry.winner .entry-funding > span { grid-area: views; }
        .leaderboard-entry.winner .entry-funding > button { grid-area: action; }
        .leaderboard-entry.winner .entry-caption {
          grid-area: caption;
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto;
          margin-top: 0;
          row-gap: 0;
          overflow-wrap: anywhere;
        }
        .leaderboard-entry.winner .winner-badge {
          grid-column: 2;
          grid-row: 1 / span 2;
          background: var(--markee-warning, #332a17);
          color: var(--markee-warning-text, #f5ce78);
        }
      `)

      const selected = list.querySelector<HTMLButtonElement>(
        '.selected-entry .entry-funding button[aria-pressed="true"]'
      )
      const card = root.querySelector("#markee-action .message-card")
      const create = card?.querySelector('.message-tools [data-cmd="create"]')
      if (!selected || !card || !create) return

      // Reuse the SDK's "Buy a New Message" command so it saves both drafts.
      selected.dataset.cmd = "create"
      selected.classList.remove("primary")
      selected.removeAttribute("aria-pressed")
      selected.removeAttribute("aria-label")
      selected.textContent = "Deselect"
      selected.title = "Return to your new message draft"
      create.remove()

      // The selected row already identifies the message. Keep its bid stats
      // and any owner/refund controls. Collapsing the list rebuilds the card.
      card
        .querySelectorAll(
          ":scope > .between, :scope > .message, :scope > .name"
        )
        .forEach((node) => node.remove())
      const tools = card.querySelector<HTMLElement>(".message-tools")
      if (tools) {
        tools.style.marginTop = "0"
        if (!tools.childElementCount) tools.remove()
      }
      const stats = card.querySelector<HTMLElement>(
        ".message-stats:first-child"
      )
      if (stats) {
        stats.style.borderTop = "0"
        stats.style.marginTop = "0"
        stats.style.paddingTop = "0"
      }
    }

    updateModal()
    const observer = new MutationObserver(updateModal)
    observer.observe(root, { childList: true })
    root.addEventListener("click", onPresetClick)
    return () => {
      window.clearTimeout(feedbackTimer)
      observer.disconnect()
      root.removeEventListener("click", onPresetClick)
    }
  }, [])

  return (
    <MarkeeModal
      {...options}
      theme={resolvedTheme === "light" ? lightTheme : options.theme}
      open
      onClose={onClose}
      wallet={wallet}
    />
  )
}
