import { rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { parseArgs } from "node:util"
import { formatUnits } from "viem"
import { anvil } from "viem/chains"

import { withAnvil } from "./anvil.mjs"
import { loadArtifacts, output } from "./artifacts.mjs"
import { runChecks } from "./checks.mjs"
import { scoreActiveSeason } from "./score.mjs"
import { seasonSettings, seedSeason } from "./season.mjs"

const manifestPath = join(output, "deployment.json")

async function main() {
  const {
    values: {
      check,
      replay,
      score,
      player,
      sponsor,
      prizes,
      "registration-minutes": minutes,
    },
  } = parseArgs({
    options: {
      score: { type: "boolean" },
      replay: { type: "boolean" },
      check: { type: "boolean" },
      player: { type: "string" },
      sponsor: { type: "string" },
      prizes: { type: "string" },
      "registration-minutes": { type: "string" },
    },
  })
  if (score) return scoreActiveSeason()
  if (replay && (check || player || minutes || sponsor || prizes)) {
    throw new Error("The replay uses the fixed 20-player test scenario.")
  }
  if (check && player)
    throw new Error("The self-test uses its own unlocked player.")
  if (
    minutes !== undefined &&
    (check || !/^(?:[1-9]|[1-5]\d|60)$/.test(minutes))
  ) {
    throw new Error("Use --registration-minutes 1–60 with season:mock:start.")
  }
  const settings = replay
    ? seasonSettings({ sponsor: "0", prizes: "1:5000,2:2500" })
    : sponsor !== undefined || prizes !== undefined
    ? seasonSettings({ sponsor, prizes })
    : undefined
  const artifacts = await loadArtifacts()
  const clearDeployment = () => rmSync(manifestPath, { force: true })
  await withAnvil(
    { interactive: !check, onStop: check ? undefined : clearDeployment },
    async (client, rpcUrl) => {
      if (!check) clearDeployment()
      console.log(`Seeding a fresh local Season on ${rpcUrl} …`)
      if (check) {
        await runChecks(client, artifacts, settings)
        return
      }
      const season = await seedSeason(client, artifacts, {
        ...(settings ?? seasonSettings()),
        player,
        registrationMinutes: minutes ? Number(minutes) : undefined,
      })
      const { manifest } = season
      if (replay) {
        await season.register(manifest.player)
        await season.writePool(manifest.player, "cancelRegistration")
        await client.setNextBlockTimestamp({
          timestamp: BigInt(manifest.startsAt),
        })
        await client.mine({ blocks: 1 })
        await season.register(manifest.player)
        await client.setNextBlockTimestamp({
          timestamp: BigInt(manifest.scoringEndsAt),
        })
        await client.mine({ blocks: 1 })
        await season.checkPool(20)
      }
      // Automine during setup, then keep the Season clock running even when idle.
      await client.setIntervalMining({ interval: 1 })
      writeFileSync(
        manifestPath,
        JSON.stringify({ rpcUrl, ...manifest }, null, 2) + "\n"
      )
      if (replay) await scoreActiveSeason()
      const count = await season.readPool("registeredCount")
      const balance = formatUnits(await season.balance(manifest.player), 6)
      const pool = formatUnits(await season.readPool("pool"), 6)
      const prizeTable = manifest.tiers
        .map(({ winners, bps }) => `${winners} × ${bps / 100}%`)
        .join(", ")
      console.log(`Local Anvil · chain ${anvil.id} · ${rpcUrl}
Edition  ${manifest.edition}
mUSDC    ${manifest.token}
Player   ${manifest.player} · ${balance} mUSDC
${count} registered · ${
        manifest.sponsorshipUsdc
      } mUSDC sponsored · ${pool} mUSDC in pool
Prizes   ${prizeTable}
Starts   ${new Date(manifest.startsAt * 1000).toISOString()}
Closes   ${new Date(manifest.registrationClosesAt * 1000).toISOString()}
Details  ${manifestPath}
Press Ctrl+C to stop and discard this local chain.`)
    }
  )
}

main().catch((error) => {
  console.error(error.shortMessage ?? error.message)
  process.exitCode = 1
})
