import "./env.mjs"

import { sdkAliases } from "./scripts/season-mock/sdk.mjs"

const seasonMode =
  process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_LOCAL_SEASON
const localEdition = seasonMode === "1" || seasonMode === "gnosis"

// import withPWA from "next-pwa"

/** @type {import('next').NextConfig} */
const nextConfig = {
  // The two dev servers compile the same routes with different public flags.
  // Keep their manifests and browser chunks separate even when both are running.
  distDir:
    seasonMode === "gnosis"
      ? ".season-mock/gnosis-next"
      : localEdition
      ? ".season-mock/next"
      : ".next",
  async redirects() {
    return localEdition
      ? [{ source: "/", destination: "/games", permanent: false }]
      : []
  },
  reactStrictMode: true,
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    domains: [
      "avatars.githubusercontent.com",
      "app.aave.com",
      "images.unsplash.com",
      "cloudflare-ipfs.com",
      "gateway.ipfs.io",
    ],
  },
  env: {
    mode: process.env.NODE_ENV,
  },
  webpack: (config) => {
    for (const [name, path] of Object.entries(sdkAliases(localEdition))) {
      config.resolve.alias[name + "$"] = path
    }
    config.resolve.fallback = { fs: false, net: false, tls: false }
    config.module.rules.push({
      test: /\.svg$/i,
      issuer: /\.[jt]sx?$/,
      resourceQuery: /icon/,
      use: ["@svgr/webpack"],
    })
    config.module.rules.push({
      test: /\.svg$/i,
      issuer: /\.[jt]sx?$/,
      resourceQuery: { not: [/icon/] },
      loader: "next-image-loader",
      options: { assetPrefix: "" },
    })
    return config
  },
  // ...withPWA({
  //   dest: "public",
  //   register: true,
  //   skipWaiting: true,
  //   disable: process.env.NODE_ENV === "development",
  // }),
}

export default nextConfig
