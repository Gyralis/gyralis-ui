import { runInNewContext } from "node:vm"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { participationRoutes } from "@/lib/participation/routes"

import RootProvider from "./root-provider"

let pathname: string
vi.mock("next/navigation", () => ({ usePathname: () => pathname }))
vi.mock("./rainbow-kit", () => ({ RainbowKit: () => null }))

// Run the theme script delivered before React mounts with a light OS preference.
function initialTheme(path: string, saved: string | null) {
  pathname = path
  const html = renderToStaticMarkup(<RootProvider>Page</RootProvider>)
  const script = html.match(/<script[^>]*>([\s\S]*?)<\/script>/)?.[1]
  if (!script) throw new Error("Missing first-paint theme script")

  const classes = new Set<string>()
  const style = { colorScheme: "" }
  const classList = {
    add: (name: string) => classes.add(name),
    remove: (...names: string[]) =>
      names.forEach((name) => classes.delete(name)),
  }
  const setItem = vi.fn()
  runInNewContext(script, {
    document: { documentElement: { classList, style } },
    localStorage: { getItem: () => saved, setItem },
    window: { matchMedia: (media: string) => ({ media, matches: false }) },
  })
  expect(setItem).not.toHaveBeenCalled()
  return { classes: [...classes], scheme: style.colorScheme }
}

describe("First paint", () => {
  beforeEach(() => vi.stubGlobal("React", React))
  afterEach(() => vi.unstubAllGlobals())

  it.each([null, "light", "system", "dark"])(
    "keeps the homepage dark with saved theme %s",
    (saved) => {
      expect(initialTheme("/", saved)).toEqual({
        classes: ["dark"],
        scheme: "dark",
      })
    }
  )

  it.each(participationRoutes)(
    "keeps the document behind %s dark even with a saved light theme",
    (path) => {
      expect(initialTheme(path, "light")).toEqual({
        classes: ["dark"],
        scheme: "dark",
      })
    }
  )

  it("honors the saved theme on pages with a theme selector", () => {
    expect(initialTheme("/eligibilities", "light")).toEqual({
      classes: ["light"],
      scheme: "light",
    })
  })
})
