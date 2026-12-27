// One-time upgrade of the pre-checkpoint Dashboard cache. Only migrate public
// Loop summaries and global wallet counts. No wallet list is present in v1.
import { readdir, readFile, writeFile } from "node:fs/promises"

const cache = ".next/cache"
const keys = ["1hive", "blockscout", "markee-gardens", "true-loopers", "rwagmi"]
let latest
for (const file of await readdir(`${cache}/fetch-cache`, {
  withFileTypes: true,
})) {
  if (!file.isFile()) continue
  const raw = await readFile(`${cache}/fetch-cache/${file.name}`, "utf8")
  if (!raw.includes("globalUniqueRegisteredUsers")) continue
  const data = JSON.parse(JSON.parse(raw).data.body)
  if (
    !data.generatedAt ||
    data.generatedAt <= (latest?.generatedAt ?? "") ||
    data.indexedBlocks?.length !== 2 ||
    data.indexedBlocks.some((b) => b.hasIndexingErrors !== false) ||
    !data.indexedBlocks.some((b) => b.chainId === 8453) ||
    data.loopSummaries.length !== keys.length ||
    !keys.every((key) =>
      data.loopSummaries.some((loop) => loop.loopKey === key)
    ) ||
    data.loopSummaries.reduce((sum, l) => sum + l.totalClaimsCount, 0) !==
      data.overview.totalClaims
  )
    continue
  latest = data
}
if (!latest) throw new Error("No verified five-Loop Dashboard cache found")
const {
  generatedAt: checkedAt,
  overview,
  loopSummaries,
  indexedBlocks,
  tokenSummaries,
} = latest
const loops = loopSummaries
  .filter((l) => l.meta.chainName === "Base")
  .map((summary) => {
    const token = tokenSummaries.find(
      (t) => t.tokenSymbol === summary.meta.tokenSymbol
    )
    if (!token || token.totalClaimedAmount !== summary.totalClaimedAmount)
      throw new Error("Invalid legacy token total")
    const { tokenAddress, tokenSymbol, tokenDecimals } = token
    return {
      summary,
      tokenAddress,
      tokenSymbol,
      tokenDecimals,
      registrations: null,
      claims: null,
    }
  })
const { blockNumber } = indexedBlocks.find((block) => block.chainId === 8453)
const snapshot = {
  chainId: 8453,
  network: "Base",
  checkedAt,
  blockNumber,
  loops,
}
const totals = {
  registered: overview.globalUniqueRegisteredUsers,
  claimed: overview.globalUniqueClaimUsers,
  checkedAt,
}
if (process.argv.includes("--export")) {
  // Keep only the seven completed detail rows shown for each archived Loop.
  for (const loop of loops) {
    if (
      loop.registrations ||
      loop.claims ||
      loop.summary.meta.chainName !== "Base"
    )
      throw new Error("Only aggregate Base summaries can be exported")
    loop.summary.periods = loop.summary.periods
      .filter(
        (p) =>
          p.periodEndedAtUnix &&
          Number(p.periodEndedAtUnix) * 1000 <= Date.parse(checkedAt)
      )
      .slice(-7)
    loop.summary.currentPeriodStats = null
    delete loop.summary.meta
  }
  await writeFile(
    "lib/dashboard/base-archive.json",
    JSON.stringify({ snapshot, totals }, null, 2) + "\n"
  )
} else {
  await writeFile(
    `${cache}/gyralis-base-v1.json`,
    JSON.stringify({ snapshot, totals })
  )
}
console.log(
  `Migrated ${loops.length} Base Loops at block ${blockNumber} (${checkedAt})`
)
