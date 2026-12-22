import "@/styles/app.css"
import "@/styles/globals.css"
import "@/styles/participation.css"
import "@/styles/magic-bento.css"

import { ReactNode } from "react"
import { env } from "@/env.mjs"

import { siteConfig } from "@/config/site"
import { fontBaloo, fontSans } from "@/lib/fonts"
import { cn } from "@/lib/utils"
import { Toaster } from "@/components/ui/toaster"
import { UpcomingLoopAlerts } from "@/components/participation/upcoming-loop-alerts"
import RootProvider from "@/components/providers/root-provider"

const url = env.NEXT_PUBLIC_SITE_URL || "https://www.gyralis.xyz/"

export const metadata = {
  metadataBase: new URL(url),
  title: `${siteConfig.name} - ${siteConfig.description}`,
  description: siteConfig.description,
  manifest: "/manifest.json",
  icons: {
    icon: "/favicon.ico",
  },
  openGraph: {
    title: siteConfig.name,
    description: siteConfig.description,
    url: url?.toString(),
    siteName: siteConfig.name,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: siteConfig.name,
    description: siteConfig.description,
  },
}

export const viewport = {
  themeColor: "#feefc4",
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <html lang="en" suppressHydrationWarning>
        <body
          className={cn(
            "app-shell-background min-h-screen font-sans antialiased",
            fontSans.variable,
            fontBaloo.variable
          )}
        >
          <RootProvider>
            {children}
            <Toaster />
            <UpcomingLoopAlerts />
          </RootProvider>
        </body>
      </html>
    </>
  )
}
