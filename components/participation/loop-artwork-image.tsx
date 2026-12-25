"use client"

import Image from "next/image"
import { useTheme } from "next-themes"

const lightCovers: Partial<Record<string, string>> = {
  "/discover/gardens.png": "/discover/gardens-light.png",
  "/discover/merits.png": "/discover/merits-light.png",
}

export function LoopArtworkImage({
  artwork,
  banner = false,
}: {
  artwork: string
  banner?: boolean
}) {
  const { resolvedTheme } = useTheme()
  const light = resolvedTheme === "light"
  const src = light ? lightCovers[artwork] ?? artwork : artwork
  const sizes = banner ? "540px" : "(max-width: 640px) 90vw, 320px"
  // Keep the original transparent brand artwork on a separate studio backdrop.
  const orbit = artwork === "/images/img_2.png"
  const studio = light && (orbit || artwork === "/rwagmi-cover.png")

  return (
    <>
      {studio && (
        <Image
          src="/discover/studio-light.png"
          alt=""
          fill
          sizes={sizes}
          className="p-studio-backdrop"
        />
      )}
      <Image
        key={src}
        src={src}
        alt=""
        fill
        sizes={sizes}
        className={
          studio ? "p-studio-mark" : !banner && orbit ? "is-orbit" : undefined
        }
      />
    </>
  )
}
