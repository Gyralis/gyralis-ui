"use client"

import { ReactNode } from "react"
import dynamic from "next/dynamic"
import { usePathname } from "next/navigation"
import { ThemeProvider } from "next-themes"

import { useIsMounted } from "@/lib/hooks/use-is-mounted"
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
  // Set the document theme before first paint, even when wallet UI waits for mount.
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="dark"
      enableSystem
      disableTransitionOnChange
    >
      {(isMounted || serverRendered) && (
        <WalletProvider>{children}</WalletProvider>
      )}
    </ThemeProvider>
  )
}
