import { spawn } from "node:child_process"
import { once } from "node:events"
import { createServer } from "node:net"
import { setTimeout as delay } from "node:timers/promises"
import { createTestClient, http, publicActions, walletActions } from "viem"
import { anvil } from "viem/chains"

const host = "127.0.0.1"

// Never attach to or reset an existing node. Checks use a separate ephemeral port.
async function availablePort(check) {
  const server = createServer()
  server.listen(check ? 0 : 8545, host)
  await once(server, "listening")
  const { port } = server.address()
  await new Promise((resolve) => server.close(resolve))
  return port
}

async function connect(rpcUrl, child) {
  const client = createTestClient({
    mode: "anvil",
    chain: anvil,
    cacheTime: 0,
    pollingInterval: 100,
    transport: http(rpcUrl, { retryCount: 0, timeout: 2000 }),
  })
    .extend(publicActions)
    .extend(walletActions)
  for (let i = 0; i < 100; i++) {
    const id = await client.getChainId().catch(() => null)
    if (child.exitCode !== null || child.signalCode) break
    if (id !== null) {
      const version = await client.request({ method: "web3_clientVersion" })
      if (
        id !== anvil.id ||
        !/^anvil/i.test(version) ||
        (await client.getBlockNumber()) !== 0n
      ) {
        throw new Error("Expected a fresh local Anvil chain on chain ID 31337.")
      }
      return client
    }
    await delay(100)
  }
  throw new Error(`Anvil did not start on ${rpcUrl}.`)
}

export async function withAnvil({ interactive = false, onStop }, run) {
  const port = await availablePort(!interactive)
  const rpcUrl = `http://${host}:${port}`
  const child = spawn(
    "anvil",
    [
      "--host",
      host,
      "--port",
      String(port),
      "--chain-id",
      String(anvil.id),
      "--accounts",
      "23",
      "--hardfork",
      "cancun",
      "--quiet",
    ],
    { stdio: ["ignore", "ignore", "inherit"] }
  )
  const closed = once(child, "close")
  let stopping = false
  function stop() {
    if (stopping) return
    stopping = true
    onStop?.()
    child.kill()
  }
  // A terminal interrupt can arrive twice when forwarded by the package manager.
  process.on("SIGINT", stop)
  process.on("SIGTERM", stop)
  try {
    const client = await Promise.race([
      connect(rpcUrl, child),
      closed.then(() => {
        throw new Error("Anvil exited during startup.")
      }),
    ])
    await run(client, rpcUrl)
    if (interactive) {
      await closed
      if (!stopping) throw new Error("Anvil stopped unexpectedly.")
    }
  } finally {
    stop()
    process.off("SIGINT", stop)
    process.off("SIGTERM", stop)
    await closed
  }
}
