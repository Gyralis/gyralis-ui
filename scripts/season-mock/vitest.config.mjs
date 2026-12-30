import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

import { sdkAliases } from "./sdk.mjs"

// Isolate the private SDK and local chain from the ordinary unit test suite.
export default defineConfig({
  esbuild: { jsx: "automatic" },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("../../", import.meta.url)),
      ...sdkAliases(),
    },
  },
  test: {
    include: ["scripts/season-mock/*.integration.mjs"],
    // Each suite builds the same local Forge artifacts.
    fileParallelism: false,
    testTimeout: 30000,
  },
})
