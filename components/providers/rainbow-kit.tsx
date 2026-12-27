"use client"

import "@rainbow-me/rainbowkit/styles.css"

import { useState, type ReactNode } from "react"
import { env } from "@/env.mjs"
import {
  darkTheme,
  getDefaultConfig,
  lightTheme,
  RainbowKitProvider,
} from "@rainbow-me/rainbowkit"
import { QueryClientProvider } from "@tanstack/react-query"
import { useTheme } from "next-themes"
import { createConfig, WagmiProvider } from "wagmi"

import { chains, transports } from "@/config/networks"
import { siteConfig } from "@/config/site"
import { createWalletQueryClient } from "@/lib/wallet-query-client"

const sharedConfig = {
  chains,
  transports,
  ssr: true,
} as const

// Wagmi initializes connectors even with ssr enabled. WalletConnect's setup
// accesses IndexedDB, so only create wallet connectors in the browser.
const wagmiConfig =
  typeof window === "undefined"
    ? createConfig(sharedConfig)
    : getDefaultConfig({
        ...sharedConfig,
        appName: siteConfig.title,
        projectId: env.NEXT_PUBLIC_WC_PROJECT_ID,
      })

export function RainbowKit({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createWalletQueryClient)
  const { forcedTheme, resolvedTheme } = useTheme()
  const theme = forcedTheme ?? resolvedTheme
  return (
    <>
      <WagmiProvider config={wagmiConfig}>
        <QueryClientProvider client={queryClient}>
          <RainbowKitProvider
            initialChain={1}
            theme={theme === "dark" ? darkTheme() : lightTheme()}
          >
            {children}
          </RainbowKitProvider>
        </QueryClientProvider>
      </WagmiProvider>
    </>
  )
}
