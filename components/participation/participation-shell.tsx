"use client"

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"
import Image from "next/image"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { AnimatePresence } from "framer-motion"
import { useTheme } from "next-themes"
import { FaDiscord, FaGithub, FaXTwitter } from "react-icons/fa6"
import {
  LuBarChart2,
  LuCompass,
  LuExternalLink,
  LuLayers,
  LuLayoutDashboard,
  LuMenu,
  LuMoon,
  LuSearch,
  LuSun,
  LuTrophy,
  LuUser,
  LuX,
} from "react-icons/lu"
import { MdOutlineGames } from "react-icons/md"

import { SITE_CANONICAL, siteConfig } from "@/config/site"
import { useIsMounted } from "@/lib/hooks/use-is-mounted"
import { WalletConnect } from "@/components/blockchain/wallet-connect"
import { LoopsMarkeeModal } from "@/components/loops/loops-markee"

import { useCardMotion } from "./card-motion-preview"
import { RightSide, RightSideToggle, SeasonSummary } from "./right-side"

const SearchContext = createContext({ search: "", clear: () => {} })
export const useParticipationSearch = () => useContext(SearchContext).search
export const useClearParticipationSearch = () => useContext(SearchContext).clear

const links = [
  { href: "/discover", label: "Explore", icon: LuCompass },
  { href: "/loops", label: "Loops", icon: LuLayers },
  {
    href: "/games",
    label: "Season Games",
    sidebarLabel: "Games",
    icon: MdOutlineGames,
  },
  { href: "/milestones", label: "Milestones", icon: LuTrophy },
  { href: "/leaderboard", label: "Leaderboard", icon: LuBarChart2 },
  { href: "/profile", label: "Profile", icon: LuUser },
]

function SidebarThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme()
  const light = useIsMounted() && resolvedTheme === "light"
  const nextTheme = light ? "dark" : "light"
  const label = `Switch to ${nextTheme} mode`
  const Icon = light ? LuMoon : LuSun
  return (
    <button
      type="button"
      className="p-theme-toggle"
      aria-label={label}
      title={label}
      onClick={() => setTheme(nextTheme)}
    >
      <Icon aria-hidden="true" />
    </button>
  )
}

export function ParticipationShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const [search, setSearch] = useState("")
  const [menuOpen, setMenuOpen] = useState(false)
  const [markeeOpen, setMarkeeOpen] = useState(false)
  const [rightSideStacked, setRightSideStacked] = useState(false)
  const [panelOpen, setPanelOpen] = useState({ desktop: true, stacked: false })
  const layout = rightSideStacked ? "stacked" : "desktop"
  const rightSideOpen = panelOpen[layout]
  const { mode, reducedMotion } = useCardMotion()
  const rightSideMotion = mode !== "off" && !reducedMotion
  const input = useRef<HTMLInputElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const sidebar = useRef<HTMLElement>(null)

  function clearSearch() {
    setSearch("")
    const url = new URL(window.location.href)
    if (url.searchParams.has("q")) {
      url.searchParams.delete("q")
      window.history.replaceState(null, "", url)
    }
    input.current?.focus()
  }

  useEffect(() => {
    if (!menuOpen) return
    const trigger = menuButton.current
    const desktop = window.matchMedia("(min-width: 641px)")
    const close = () => setMenuOpen(false)
    desktop.addEventListener("change", close)
    sidebar.current?.querySelector("button")?.focus()
    const background = document.querySelectorAll<HTMLElement>(
      ".participation-app > :is(.p-skip-link,.p-app-main,.p-bottom-nav)"
    )
    background.forEach((element) => {
      element.inert = true
    })
    return () => {
      desktop.removeEventListener("change", close)
      background.forEach((element) => {
        element.inert = false
      })
      trigger?.focus()
    }
  }, [menuOpen])

  useEffect(() => {
    const media = window.matchMedia("(max-width: 1250px)")
    const update = () => setRightSideStacked(media.matches)
    try {
      setPanelOpen({
        desktop:
          window.localStorage.getItem("gyralis:right-side:desktop") !==
          "closed",
        stacked:
          window.localStorage.getItem("gyralis:right-side:stacked") === "open",
      })
    } catch {
      // Storage may be blocked. Keep in-memory preferences for this visit.
    }
    update()
    media.addEventListener("change", update)
    return () => media.removeEventListener("change", update)
  }, [])

  function toggleRightSide() {
    setPanelOpen({ ...panelOpen, [layout]: !rightSideOpen })
    try {
      window.localStorage.setItem(
        `gyralis:right-side:${layout}`,
        rightSideOpen ? "closed" : "open"
      )
    } catch {
      // The toggle still works without persistent storage.
    }
  }

  useEffect(() => {
    setMenuOpen(false)
    setSearch(new URLSearchParams(window.location.search).get("q") ?? "")
  }, [pathname])

  useEffect(() => {
    // Pointer effects cache card positions; refresh after an instant layout change.
    const frame = requestAnimationFrame(() =>
      window.dispatchEvent(new Event("gyralis:layout-change"))
    )
    return () => cancelAnimationFrame(frame)
  }, [rightSideOpen, rightSideStacked])
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        markeeOpen ||
        (!menuOpen && document.querySelector('[aria-modal="true"]'))
      )
        return
      if (menuOpen) {
        if (event.key === "Escape") setMenuOpen(false)
        if (event.key === "Tab") {
          const links =
            sidebar.current?.querySelectorAll<HTMLElement>("button, a[href]")
          if (!links?.length) return
          const first = links[0],
            last = links[links.length - 1]
          if (document.activeElement === (event.shiftKey ? first : last)) {
            event.preventDefault()
            const next = event.shiftKey ? last : first
            next.focus()
          }
        }
        return
      }
      if (
        event.key === "/" &&
        !event.metaKey &&
        !event.altKey &&
        !event.ctrlKey &&
        !(
          event.target instanceof HTMLElement &&
          (event.target.matches("input,textarea,select") ||
            event.target.closest('[role="dialog"]') ||
            event.target.isContentEditable)
        )
      ) {
        event.preventDefault()
        input.current?.focus()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("keydown", onKey)
    }
  }, [menuOpen, markeeOpen])

  return (
    <SearchContext.Provider value={{ search, clear: clearSearch }}>
      <div className="participation-app participation-theme">
        <a href="#participation-content" className="p-skip-link">
          Skip to content
        </a>
        {menuOpen && (
          <button
            className="p-nav-scrim"
            tabIndex={-1}
            aria-label="Close navigation"
            onClick={() => setMenuOpen(false)}
          />
        )}
        <aside
          ref={sidebar}
          role={menuOpen ? "dialog" : undefined}
          aria-modal={menuOpen || undefined}
          id="participation-sidebar"
          className={`p-sidebar ${menuOpen ? "is-open" : ""}`}
          aria-label="App sidebar"
        >
          {menuOpen && (
            <button
              type="button"
              className="p-icon-button self-end"
              aria-label="Close navigation"
              onClick={() => setMenuOpen(false)}
            >
              <LuX aria-hidden />
            </button>
          )}
          <Link
            href="/discover"
            onClick={() => setMenuOpen(false)}
            className="p-brand"
          >
            <Image src="/gyralis-logo.svg" width={34} height={34} alt="" />
            <span>GYRALIS</span>
          </Link>
          <nav aria-label="Main navigation">
            {links.map(({ href, label, sidebarLabel = label, icon: Icon }) => (
              <Link
                href={href}
                key={href}
                aria-label={sidebarLabel}
                onClick={() => {
                  setMenuOpen(false)
                  setSearch("")
                }}
                aria-current={pathname.startsWith(href) ? "page" : undefined}
              >
                <Icon aria-hidden="true" />
                <span>{sidebarLabel}</span>
              </Link>
            ))}
          </nav>
          <div className="p-sidebar-footer">
            <Link
              onClick={() => setMenuOpen(false)}
              href="/dashboard"
              aria-current={pathname === "/dashboard" ? "page" : undefined}
              aria-label="Dashboard"
              className="p-dashboard-link"
            >
              <LuLayoutDashboard aria-hidden="true" />
              <span>Dashboard</span>
            </Link>
            <a
              href={siteConfig.links.github}
              target="_blank"
              rel="noopener noreferrer"
            >
              <FaGithub aria-hidden="true" />
              GitHub
              <LuExternalLink
                className="p-sidebar-external"
                aria-hidden="true"
              />
            </a>
          </div>
          <footer className="p-sidebar-social" aria-label="Gyralis links">
            <a
              href={SITE_CANONICAL}
              aria-label="Gyralis website"
              target="_blank"
              rel="noopener noreferrer"
            >
              <span className="p-sidebar-social-logo" aria-hidden="true" />
            </a>
            <a
              href={siteConfig.links.discord}
              aria-label="Gyralis Discord"
              target="_blank"
              rel="noopener noreferrer"
            >
              <FaDiscord aria-hidden="true" />
            </a>
            <a
              href={siteConfig.links.twitter}
              aria-label="Gyralis on X"
              target="_blank"
              rel="noopener noreferrer"
            >
              <FaXTwitter aria-hidden="true" />
            </a>
            <span>· v.3.0</span>
            <SidebarThemeToggle />
          </footer>
        </aside>
        <div className="p-app-main">
          <header className="p-topbar">
            <button
              type="button"
              ref={menuButton}
              className="p-icon-button p-menu-button"
              onClick={() => setMenuOpen(!menuOpen)}
              aria-label={menuOpen ? "Close navigation" : "Open navigation"}
              aria-expanded={menuOpen}
              aria-controls="participation-sidebar"
            >
              {menuOpen ? <LuX /> : <LuMenu />}
            </button>
            <form
              className="p-global-search"
              onSubmit={(event) => {
                event.preventDefault()
                if (!["/discover", "/loops", "/games"].includes(pathname))
                  router.push(`/discover?q=${encodeURIComponent(search)}`)
              }}
              role="search"
            >
              <LuSearch aria-hidden="true" />
              <input
                ref={input}
                aria-label="Search Loops, Season Games, ecosystems"
                placeholder="Search Loops, Season Games, ecosystems..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <kbd>/</kbd>
              {search && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={clearSearch}
                >
                  <LuX />
                </button>
              )}
            </form>
            <WalletConnect compact className="p-topbar-wallet" />
            <RightSideToggle open={rightSideOpen} onToggle={toggleRightSide} />
          </header>
          <div
            className={`p-app-grid ${
              rightSideOpen ? "is-right-side-open" : ""
            }`}
            data-right-side-motion={rightSideMotion ? "" : undefined}
            onTransitionEnd={(event) => {
              if (
                event.target === event.currentTarget &&
                event.propertyName === "transform"
              )
                window.dispatchEvent(new Event("gyralis:layout-change"))
            }}
          >
            <SeasonSummary
              open={panelOpen.stacked}
              onToggle={toggleRightSide}
            />
            <AnimatePresence
              initial={false}
              onExitComplete={() =>
                window.dispatchEvent(new Event("gyralis:layout-change"))
              }
            >
              {rightSideOpen && (
                <RightSide
                  key="right-side"
                  stacked={rightSideStacked}
                  onOpenMarkee={() => setMarkeeOpen(true)}
                />
              )}
            </AnimatePresence>
            <main tabIndex={-1} id="participation-content" className="p-page">
              {children}
            </main>
          </div>
        </div>
        <nav className="p-bottom-nav" aria-label="Mobile navigation">
          {links
            .filter((item) => item.href !== "/milestones")
            .map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                aria-current={pathname.startsWith(href) ? "page" : undefined}
              >
                <Icon />
                <span>{label}</span>
              </Link>
            ))}
        </nav>
      </div>
      {markeeOpen && <LoopsMarkeeModal onClose={() => setMarkeeOpen(false)} />}
    </SearchContext.Provider>
  )
}
