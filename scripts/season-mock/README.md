# Mock Season on Anvil

The launcher runs the prize pool contracts on a disposable local chain. The UI uses the SDK for wallet approval, registration, cancellation and prize claims. The launcher supports mock scoring and local Merkle settlement. The sample UI is opt-in with `NEXT_PUBLIC_LOCAL_SEASON=preview` in development. Without a selected season source the app shows no sample registration, game progress or standings. Production builds disable these rehearsal modes.

## Run all phases

With the [self-test prerequisites](#run-the-self-test) installed, run this from the project root.

```sh
pnpm season:mock:all
```

This runs both test suites below. It deploys fresh pools, tests registration, cancellation and late re-entry, scores the final roster, publishes the Merkle root and checks payouts of 10, 5 and 5 mUSDC. It advances Anvil time automatically and exits after the checks. It uses temporary ports and the app’s SDK actions without opening a browser or changing your interactive Season.

## Rehearse a ten-minute Season on Anvil

```sh
pnpm season:mock:test-fast
```

This optional test requires GitHub CLI read access to the [tagged Solidity sources](https://github.com/Gyralis/contracts-evm/tree/sdk-v3.2.0/contracts/prizepools) on first use. It caches the pinned release and OpenZeppelin submodule under `.season-mock/`. It rebuilds the original edition and factory with Forge and checks both bytecodes against the SDK. In a separate `.season-mock/fast-test-only/` build it lowers just the two minimum windows in `PoolMath.sol` and checks the edition ABI and unchanged factory. The standard commands keep the original SDK bytecode.

The test uses a disposable local chain and advances block timestamps. To simulate a specific wallet, set `SEASON_MOCK_PLAYER` to its public address for this command. Anvil gives it 100 mUSDC and signs locally through account impersonation. This does not fund any public network.

| Time (MM:SS)              | What the test checks                                               |
| ------------------------- | ------------------------------------------------------------------ |
| 00:00–03:00               | Enter, cancel and recover the 1 mUSDC fee                          |
| 03:00–05:00               | Re-enter after cancellation closes                                 |
| 05:00–06:00               | Rank 20 entries and publish the root at the last allowed timestamp |
| 06:00–07:00               | Block claims during the 60-second dispute period                   |
| After 07:00 through 10:00 | Verify three payouts, then check expiry                            |

Claims open on the first block **after** the dispute deadline. The claim deadline itself is inclusive. Earlier publication moves both deadlines earlier. A missing root gives players 180 seconds from the publication deadline to request refunds. These shortened windows are for mock tokens only.

## Follow a Gnosis deployment

Set `NEXT_PUBLIC_LOCAL_SEASON=gnosis` in the ignored `.env.development.local` and run `pnpm dev` for [Games](http://localhost:3000/games) and [Loops](http://localhost:3000/loops). Alternatively use `pnpm season:gnosis:dev` on port 3108. Run one Gnosis UI at a time because both share a Next build directory. The token is mUSDC and wallet transactions cost real xDAI on Gnosis Mainnet. Opening the UI reads public data without loading the operator key.

Edit `ticketSeason` in [config/gnosis-settings.mjs](../../config/gnosis-settings.mjs) and restart the dev server when switching editions.

- `editionId` selects the factory slot. The ticket waits while the slot is empty, then verifies the factory, implementation, token, creation block and edition. The UI reads the fee, actual balance, tiers, minimum players, deadlines and wallet state from the contracts. No local deployment file or player list is needed.
- `guarantee` is a decimal mUSDC target or `null`. The target is informational. It never transfers funds or changes payouts. Edition 7 targets 150 mUSDC and the existing token has only 100 mUSDC in total supply. The actual funded pool is shown separately.
- `scoringSeconds` is the additional off-chain scoring interval after registration closes. Zero means scoring ends at registration close. The contract controls publication, review, claims and refunds. Times in the operator plan are seconds.

The default UI never substitutes another edition. Existing explicitly configured editions remain accessible by ID for refunds and claims. The status command follows the UI target. A target does not create or settle a season.

### Configure the operator separately

The operator uses the first entry in `editions`. Before launching a new edition through the operator, prepend its approved plan with the same ID and scoring duration as `ticketSeason`. Keep existing plans for historical checks. A deployment made independently through the trusted factory needs no duplicate operator plan for the UI.

- `ticket` is a decimal string in mUSDC. Each player also needs xDAI for network fees.
- Each tier pays `bps` basis points per winner. The mock allocates 10,000 basis points across at most `minParticipants` places. For example, one winner at 5,000 and two at 2,500 pays 50/25/25.
- All durations are seconds. Cancellation closes after `early`. Registration then stays open for `late`. Scoring continues for `scoring` seconds after registration closes. Set it to zero to score immediately.
- The publication deadline is `publication` seconds after scoring ends. The operator publishes automatically once scoring ends if the minimum was met. The `dispute` period starts when the root is published. The `claim` period follows review and also sets the refund duration if the edition fails. These short windows require the mock implementation.

### Run the operator

The Gnosis deployment, signing and settlement commands live under `scripts/season-mock/operator/`. They use the verified deployment record `.season-mock/gnosis-mock-pools.json`. Store public wallet addresses in scoring order in `.season-mock/gnosis-<id>-players.json` as a JSON array. Include at least the configured minimum. Only registered players receive rankings.

1. Run `pnpm season:gnosis:check` to check balances and simulate creation of a new edition without signing.
2. Run `pnpm season:gnosis:launch` to create it and leave the process running through publication. This spends operator gas on Gnosis Mainnet. After an interruption, `pnpm season:gnosis:resume` verifies the recorded launch and resumes settlement.
3. Run `pnpm season:gnosis:status` to read the current edition's pool, deadlines and test wallets from one Gnosis block. Use `pnpm season:gnosis:status 3` for an older edition or add `--watch` to follow changes. It uses no signer. A matching deployment JSON optionally adds wallet details.

For manual results, replace step 2 with `node scripts/season-mock/operator/gnosis-season.mjs --create-only`. It creates the edition on Gnosis with the configured tiers and stops after verifying deployment. The saved plan also disables automatic scoring and publication on resume. The operator must publish the results separately by the printed deadline or the edition enters refunds.

For a manual UI rehearsal, add `--fund-later` after `--create-only` to start the clock while players still need funding. The launcher reports low player balances as warnings. Players still need tokens and gas to register, and the contract still enforces the minimum entry count.

The Register button requests an exact allowance only when needed, then a separate registration signature. The Gnosis UI reads the per-edition proof bundle from `.season-mock/gnosis-<id>-merkle.json` until a backend supplies it. Use the [settlement output format](settlement.mjs), including chain, edition, creation and snapshot hashes, root and wallet proofs. The UI requires a matching deployment, published root, valid wallet proof and on-chain prize amount. A leaderboard file is unnecessary. Without a verified proof the claim button stays unavailable. The UI never generates scores or publishes results.

## See the Anvil Season in the app

After installing the prerequisites below, run `pnpm season:mock:dev` and open [Games](http://127.0.0.1:3107/games). The mock server uses port 3107 and compiles into `.season-mock/next` so it can run alongside the regular app. In another terminal, start a Season with extra time to test the wallet.

```sh
pnpm season:mock:start --sponsor 0 --prizes 1:5000,2:2500 --registration-minutes 30
```

The Season header should show 19 entries, a 19 mUSDC pool, a 1 mUSDC fee and three paid places. It refreshes on edition events and polls once a second for clock changes and restarts. The app checks the creation block hash because a fresh deployment can reuse addresses.

1. In a dedicated test wallet, use Anvil account 0 (`0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266`). Alternatively, launch with `--player` and your own test address. Keep private keys out of the app. The standard Anvil keys are public.
2. Select **Connect test wallet** and switch to Anvil using chain ID `31337`, RPC `http://127.0.0.1:8545` and currency `ETH`. The player starts with 100 mUSDC.
3. Confirm **Approve 1 mUSDC**. Approval alone leaves the pool and player balances unchanged. Confirm **Register** in a second wallet transaction. The player should have 99 mUSDC and the pool should have 20 entries and 20 mUSDC.
4. Confirm **Cancel registration** while the cancellation timer is active. The fee returns to the player. You can register again until registration closes. To start with an existing entry, use account 4 (`0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65`).

`--registration-minutes` accepts 1–60 whole minutes and defaults to 2. Cancellation closes halfway through registration. In the example above, the first 15 minutes allow cancellation and the next 15 allow late entry only. The timers use Anvil block timestamps. Games and scoring remain previews.

## Generate the mock leaderboard

Keep the current Anvil process running. Once the Games header says “Awaiting results”, run this in a separate terminal.

```sh
pnpm season:mock:score
```

The command reads registration and cancellation events through the first block at or after the scoring cutoff. It verifies active entries against `entry(account)` and `registeredCount()`, then reads `prizeOf(rank)` from that same block. It writes the ranked wallets and raw six-decimal prize amounts to `.season-mock/leaderboard.json`. It sends no transactions. Running it again on the same Season reproduces the same file.

The mock assigns 1,250 points to the test player, 1,100 to account 4 and 950 to account 5 if they are still registered. Other active test wallets receive scores from 900 down in roster order. Additional wallets follow in sorted address order. Only the scores are simulated. The projected prizes follow the edition's tiers and pool. They are subject to publication and dispute review.

Open Games to see the first three players and your own position, or select **Anvil Season** on the [Leaderboard](http://127.0.0.1:3107/leaderboard?view=season) for the complete list. The UI checks the deployment and snapshot block hashes before displaying the file. Scoring alone leaves the Merkle root unset. The operator has one hour of chain time after scoring ends to publish before refunds activate.

## Open claims and test a payout

Once the leaderboard is ready, keep the Anvil process running and run the following in a separate terminal.

```sh
pnpm season:mock:settle
```

This local-only command rebuilds the leaderboard from the scoring block, compares it with the saved file, and uses SDK v3.2.0 to generate and verify one proof per winning wallet. It saves `.season-mock/merkle.json`, publishes its root using the unlocked Anvil operator, then advances the local chain past the dispute deadline. Repeating this command checks the existing publication. It does not claim prizes for participants.

On Games or the Anvil Season leaderboard, connect the winning wallet to chain 31337. The UI checks the wallet's proof against the on-chain root and confirms the amount with `prizeOf(rank)`. In the replay scenario, account 0 can select **Claim 10 mUSDC** and confirm one wallet transaction. Its mUSDC balance should rise from 99 to 109. The UI then shows **Claimed** and removes the button. The pool headline shows the original prize pool, and the leaderboard shows how much has been paid out.

### Replay after a restart

If the previous local chain is gone, run `pnpm season:mock:replay` in place of `season:mock:start`. It creates a fresh unsponsored 50/25/25 Season, registers account 0, cancels, re-enters late, advances the local clock to the scoring cutoff and generates the 20-wallet leaderboard. It leaves Anvil running. Run `pnpm season:mock:settle` again to open claims on this fresh chain. The replay has new block hashes and does not recover other custom transactions.

## Run the self-test

Install the repository dependencies and have `anvil`, `forge` and `tar` on your PATH. On the first run, Forge downloads Solidity 0.8.24 if needed. The GitHub CLI (`gh`) needs read access to the [SDK release](https://github.com/Gyralis/contracts-evm/releases/tag/sdk-v3.2.0). Alternatively, place the release asset `gyralis-sdk-3.2.0.tgz` in `.season-mock/` at the project root. The launcher verifies the archive checksum on every run.

```sh
pnpm season:mock:test
pnpm season:mock:test-sdk
```

Each command uses its own temporary loopback port and leaves an interactive chain alone.

`season:mock:test` runs the original sponsored Season and four unsponsored cases. These cover five ranked prizes, winner takes all, a 50/25/25 split and a pool that drops below the minimum of five participants. Three wallets cancel, one re-enters early, one re-enters late and one stays out. The checks compare entry status, each cancellation refund, contract balances and per-rank prizes. The underfilled pool refunds all remaining players.

`season:mock:test-sdk` exercises the same integration code as the app with unlocked Anvil wallets. It checks read-only access, wallet and deployment mismatches, approval, registration, event delivery, cancellation, closed registration and a refund. It verifies all three prize payouts on a disposable Season and checks that early, invalid, non-winning and repeated claims are blocked.

The development build and integration test load the edition client from the verified release archive. Ordinary installs do not require private registry access. The app, Wagmi and RainbowKit use viem 2.55.10 from the lockfile, which satisfies the SDK's `^2.55.0` peer dependency.

## Change sponsorship and prizes

`season:mock:start` and `season:mock:test` accept `--sponsor` and `--prizes`. Passing either option to the contract test runs only that configuration with 19 seeded players and one test player. The interactive launcher leaves the player unregistered.

```sh
pnpm season:mock:test --sponsor 0
pnpm season:mock:test --sponsor 0 --prizes 1:10000
pnpm season:mock:start --sponsor 0 --prizes 1:5000,2:2500
```

- `--sponsor` is an amount in mUSDC, up to the operator's 100 mUSDC balance, with up to six decimal places. Zero skips approval and sponsorship. The default is 80.
- `--prizes` sets consecutive tiers using the SDK's `winners:bps` format. Each winner receives that share of the pool. In `1:5000,2:2500`, first place gets 50%, second and third get 25% each.
- The factory requires a nonempty prize table even at zero sponsorship. Omitting the flag supplies the default five tiers. This mock allows up to five initial paid positions because its participation minimum is five. Total shares cannot exceed 10,000 basis points. Unallocated funds and rounding residue can be swept to the treasury after expiry.
- The operator can update tiers until registration closes. The test simulates an update on both sides of the cutoff without changing the configured payouts. Prize amounts shown by these checks come from `prizeOf(rank)` before Merkle publication.

## Start an interactive chain

```sh
pnpm season:mock:start
```

The player defaults to Anvil account 0. To fund a separate test wallet, supply its **public address** when starting the chain.

```sh
pnpm season:mock:start --player 0x1234567890123456789012345678901234567890
```

Replace the example address with your test address. Use a dedicated development wallet. Never use Anvil’s publicly known accounts for real funds.

| Setting      | Local value                                              |
| ------------ | -------------------------------------------------------- |
| Network      | Anvil, chain ID 31337, ETH, `http://127.0.0.1:8545`      |
| Player       | 100 mUSDC and local gas funds, initially unregistered    |
| Roles        | Accounts 1, 2 and 3 are operator, guardian and treasury  |
| Participants | Accounts 4–22 each paid 1 mUSDC                          |
| Pool         | 80 sponsored + 19 entries = 99 mUSDC before player entry |
| Prize tiers  | 40%, 25%, 15%, 12% and 8%                                |

The launcher uses viem with the SDK v3.2.0 factory and edition bytecode and ABIs. Only the six-decimal test token is compiled locally. It starts a fresh chain and refuses to reuse port 8545 if occupied.

The terminal prints the addresses and UTC times. `.season-mock/deployment.json` holds the addresses, seeded wallets and Unix timestamps in seconds. The clock starts during deployment. Scoring ends two minutes after registration closes.

Press Ctrl+C to stop Anvil. Restart the command for a new Season. All on-chain state is temporary. The SDK archive and compiler output stay in the ignored `.season-mock/` directory.
