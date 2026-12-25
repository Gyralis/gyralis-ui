"use client"

import { ReactNode } from "react"
import { usePathname } from "next/navigation"
import { ThemeProvider } from "next-themes"

import { useIsMounted } from "@/lib/hooks/use-is-mounted"
import { isParticipationRoute } from "@/lib/participation/routes"
import { RainbowKit } from "@/components/providers/rainbow-kit"

interface RootProviderProps {
  children: ReactNode
}

export default function RootProvider({ children }: RootProviderProps) {
  const isMounted = useIsMounted()
  const pathname = usePathname()
  // Keep one wallet and query provider across navigation. Only Leaderboard
  // renders before mount, using RainbowKit's server-safe wallet configuration.
  const canRender = isMounted || pathname === "/leaderboard"
  // Match the document behind the dark app shell, including during overscroll.
  const darkPage = pathname === "/" || isParticipationRoute(pathname)
  return (
    <ThemeProvider
      attribute="class"
      forcedTheme={darkPage ? "dark" : undefined}
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      {canRender && <RainbowKit>{children}</RainbowKit>}
    </ThemeProvider>
  )
}
