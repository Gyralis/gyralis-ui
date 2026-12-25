"use client"

import { ReactNode } from "react"
import dynamic from "next/dynamic"
import { usePathname } from "next/navigation"
import { ThemeProvider } from "next-themes"

import { useIsMounted } from "@/lib/hooks/use-is-mounted"
import { isParticipationRoute } from "@/lib/participation/routes"
import { RainbowKit as ServerRainbowKit } from "@/components/providers/rainbow-kit"

const RainbowKit = dynamic(
  () =>
    import("@/components/providers/rainbow-kit").then(
      ({ RainbowKit }) => RainbowKit
    ),
  { ssr: false }
)

interface RootProviderProps {
  children: ReactNode
}

export default function RootProvider({ children }: RootProviderProps) {
  const isMounted = useIsMounted()
  const pathname = usePathname()
  // The public leaderboard has server-fetched initial data. Keep legacy routes
  // behind their existing mount gate while allowing this route to render HTML.
  const serverRendered = pathname === "/leaderboard"
  const WalletProvider = serverRendered ? ServerRainbowKit : RainbowKit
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
      {(isMounted || serverRendered) && (
        <WalletProvider>{children}</WalletProvider>
      )}
    </ThemeProvider>
  )
}
