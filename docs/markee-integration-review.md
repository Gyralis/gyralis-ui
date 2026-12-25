# Markee integration review for Gyralis

23 December 2026 · Base mainnet (8453) · `@markee_team/sdk@0.1.0-beta.26`

## Local integration after the review

The [official sign and payment modal](../components/loops/loops-markee.tsx) now replace the sidebar preview locally. The sign uses the participation shell's dark palette and all four optional moderation filters. Selecting it opens the SDK modal in Gyralis. RainbowKit supplies the wallet. The app leaves site registration off and uses the SDK's standard view reporting and draft checks.

The [SDK fetch adapter](../lib/markee/client.ts) checks the Base board and hides unverified or stale content. It passes payment requests and responses through unchanged. Gyralis currently relies on the official SDK and wallet for payment review. It does not independently validate the transaction destination, amount or approval permissions.

Test with the intended wallets before a production rollout. The original findings and display-only example below describe the pre-integration review.

## Original assessment

**Recommendation — start with a labeled, display-only sign if third-party view reporting is acceptable. Hold embedded wallet payments until transaction checks and treasury controls are in place.** The package matched public source. The main financial risks are who can redirect the stream and how much the wallet relies on Markee's server to describe a payment.

**Beneficiary** — [`0x6036DBd7Dfd8167A8C4F097ed4699c4c6BBdbbb5`](https://basescan.org/address/0x6036DBd7Dfd8167A8C4F097ed4699c4c6BBdbbb5). This Safe received an active ETHx flow at the observation block. Its one owner also administers the board. Verify that this is the intended Gyralis treasury through an independent internal record. The chain establishes control, but it cannot establish a person's identity or organizational authorization.

## 1. Board and funds

I compared the [Markee board](https://www.markee.xyz/markee/0x207e262B9eeF44A29c124d7B61Eb0f99374184A3), its [public snapshot](https://www.markee.xyz/api/sdk/v1/snapshot?placement=%7B%22kind%22%3A%22board%22%2C%22chainId%22%3A8453%2C%22address%22%3A%220x207e262B9eeF44A29c124d7B61Eb0f99374184A3%22%7D) with the supplied rules, and read-only calls at [block 74,322,015](https://basescan.org/block/74322015) on 23 December at 19:39:38 UTC. Base's public RPC and PublicNode agreed on the admin, beneficiary, factory, beacon, split, top rate and outgoing flow. Values can change.

| Check | Result |
| --- | --- |
| [Board](https://basescan.org/address/0x207e262B9eeF44A29c124d7B61Eb0f99374184A3) | `0x207e262B9eeF44A29c124d7B61Eb0f99374184A3` passes checksum. Gyralis, website, For Rent, `streaming-1.2.0`, create-and-stream enabled |
| [Creator and board admin](https://basescan.org/address/0xa25211B64D041F690C0c818183E32f28ba9647Dd) | `0xa25211B64D041F690C0c818183E32f28ba9647Dd` had no bytecode and was the sole owner of the beneficiary Safe |
| Beneficiary controls | Safe 1.4.1, threshold 1 of 1. Module enumeration returned no enabled modules. No independent second approval is required by this threshold |
| Board health | Registered in factory, beacon reported unpaused, Superfluid Host reported not jailed, RevNet enabled. Snapshot was fresh with no warnings |
| Content | 2 registered entries including an empty seed. One displayed entry, “HELLO LOOPERS!” by `mati0x`, 1 reported view. [Entry](https://basescan.org/address/0x2b12e68e6701dB4d89FAB2Aea35aba67bCe9294c) owner and active backer matched the admin |
| Limits | Message 222 UTF-8 bytes, name 22 bytes. Emoji can use multiple bytes. Minimum 999,999,997,884,000 wei per SDK month |
| Price | Leader 380,517,503 wei/s ≈ 0.001 ETHx/month. The sign suggested **0.002 ETH/mo** to change. This is a rounded UI suggestion, subject to competing bids and separate funding requirements |
| Website | No verified URLs, site URL or logo in the API. Markee's [directory](https://www.markee.xyz/api/streaming/leaderboards) listed three Gyralis boards, including `0x0C66…bed0` and `0x8Ffb…5280`. Pin the full requested address |

### What actually moved

- The [creation receipt](https://basescan.org/tx/0xdf2ce970598a1ee8c7c8865cc096c4f9341e115c479c7c5721febb3f84d61522) at block 74,313,795 recorded the requested board, admin and beneficiary in the factory event.
- The [winning stream transaction](https://basescan.org/tx/0x23f56893a68412ce1c35b548f44eb676ac71f61a862ea34ced34b6bfa7872637) at block 74,320,727 called `createMarkeeAndStream` with 0.002999999993652 ETH and a rate of 380,517,503 wei/s. The [implementation](https://basescan.org/address/0x1C4Eaf6615A984b63Dd1e7A3dB583A08D20024fA#code) wraps ETH to the caller's ETHx, pulls the missing refundable deposit and opens the stream. **The transaction value is funding. It does not cap the rental duration or total spend.**
- Superfluid's `getFlow` returned **235,920,851 wei/s** from the board to the beneficiary, matching the 6,200 basis point share after integer rounding. That is 0.000619999996428 ETHx per 2,628,000 seconds if unchanged. The remaining 144,596,652 wei/s accrues for settlement.
- The second 3,800 basis point setting applies **inside the retained portion**. With the observed settings, around 14.44% of gross goes through RevNet in the fee receiver's name and 23.56% in backers' names at successful settlement. Both use project 7. These are shares of payment routing, not guaranteed MARKEE yields or immediate ETH payouts. Failed settlement can defer credit. See the [verified factory](https://basescan.org/address/0x37f420fdE5c98e611EB7cb9b74ef579D84697039#code) and [settlement logic](https://github.com/1Hive/markee/blob/be0ffe956551c21e94bb533ce028e5257dca4362/contracts/v1.3/streaming/StreamingLeaderboard.sol#L915-L1009).
- The winning backer's board deposit was 5,479,452,043,200 wei of ETHx, equal to four hours at that rate. Board ETHx allowance was zero. The board still had CFA CREATE permission with zero remaining flow-rate allowance for that backer. This observation applies only to this account, board and block.
- While outbid, a backer can continue streaming and receive offsetting refunds through a distribution pool. Pool connection, claimable refunds, settlement, stopping the flow, withdrawing the board deposit and unwrapping ETHx are distinct operations. Check available ETHx, the Superfluid buffer and other flows. Losing first place or closing Gyralis does not stop the stream. Insufficient balance risks liquidation.

### Who can change this

| Control | Observed authority and consequence |
| --- | --- |
| Board admin | Can transfer administration, change the minimum and redirect the live stream with `setBeneficiaryAddress`. One compromised key could affect both incoming revenue and funds already held in the Safe. For shared funds, move both roles under independent multi-owner approval. Changing only the Safe threshold leaves the board admin able to redirect revenue |
| [Factory](https://basescan.org/address/0x37f420fdE5c98e611EB7cb9b74ef579D84697039) | Admin can change splits, RevNet settings and fee recipient. The [4-of-8 Safe](https://basescan.org/address/0xAf4401E765dFf079aB6021BBb8d46E53E27613DB) was factory admin, platform fee receiver, beacon admin and guardian. The board admin was one of its eight owners |
| Upgrade path | The board clone points to a [forwarder](https://basescan.org/address/0x4af357D5518Ef0C81fFAEaf548A086DdcaFFec39#code) that exposes a [beacon](https://basescan.org/address/0x1359f5AaC7c9f939f5b418815Aa1cfbE66f86F1b#code). The reported upgrade delay was 172,800 seconds, with no pending implementation or role changes. The board address can stay fixed while behavior changes. The delay does not protect ordinary beneficiary or fee changes |

The factory matched Sourcify exactly. The current implementation's Solidity file matched the BaseScan verified source. BaseScan labeled the forwarder and beacon unverified, and Sourcify returned no match for those two. Their getters and the clone target were checked directly. Treat the [forwarder](https://github.com/1Hive/markee/blob/be0ffe956551c21e94bb533ce028e5257dca4362/contracts/upgrade/BeaconForwarder.sol) and [beacon source](https://github.com/1Hive/markee/blob/be0ffe956551c21e94bb533ce028e5257dca4362/contracts/upgrade/BoardBeacon.sol) as design references pending deployed bytecode verification.

| Base dependency | Address |
| --- | --- |
| ETHx payment token | `0x46fd5cfB4c12D87acD3a13e92BAa53240C661D93` |
| MARKEE reward token | `0xF6627cF19317C33B457f77452876e6e297c4942F` |
| Superfluid Host | `0x4C073B3baB6d8826b8C5b229f3cfdC1eC6E47E74` |
| Constant Flow Agreement (CFA) | `0x19ba78B9cDB05A877718841c574325fdB53601bb` |
| Winning entry's refund pool | `0x7AC81d1d365907762487C3CB29Aa457021900226` |
| RevNet terminal | `0x130f5Dd2bD8805443Cf41755253D778a75a67f53` |
| Safe MultiSend used for some Rabby proposals | `0x38869bf66a61cF6bDB996A6aE40D5853Fd43B526` |

These are identifiers for verification. Use the reviewed contract flow for rentals. A direct transfer to any of these addresses does not buy a message.

## 2. Package integrity and advisories

The local install pins [beta.26](https://www.npmjs.com/package/@markee_team/sdk/v/0.1.0-beta.26), published 8 December 2026 by `markee_team`. It was the registry's latest version at review time. MIT license, ESM, Node ≥20, optional React peer `^18.2.0 || ^19.0.0`. There are no declared runtime dependencies, optional runtime packages or consumer install hooks. The package's build and prepack scripts are for publishing. Its bundled assistant guide is documentation, with no install hook to execute it.

| Check | Evidence |
| --- | --- |
| Dependency delta | Only Markee was added to production. The React adapter uses existing React 18.3.1 → loose-envify 1.4.0 → js-tokens 4.0.0. No new wallet connector, RPC library, analytics package or React instance. Upstream build tooling includes esbuild, tsx, TypeScript and React/Node types |
| [Registry metadata](https://registry.npmjs.org/@markee_team%2fsdk/0.1.0-beta.26) | Tarball SHA-512 matched the lockfile and registry. Both registry signatures verified against the [npm keys](https://registry.npmjs.org/-/npm/v1/keys), using the same key. All 24 installed files matched the tarball with no extras |
| Source reproduction | Rebuilt both JavaScript bundles in isolation from [commit ea4b4500](https://github.com/1Hive/markee/tree/ea4b4500f33edad4a8f4c22daa7b9eeb4bb67e44/packages/sdk) with esbuild 0.25.12. Both matched byte for byte. The registry metadata did not supply a source provenance attestation. A matching build establishes reproducibility, not publisher security |
| Runtime review | Inspected the shipped bundles and matching source. No remote script loader, dynamic code execution, direct private-key or seed handling, cookie reads, independent browser RPC service, telemetry beacon or additional WebSocket client found in the reviewed SDK. A wallet connector can use its own services |
| Tests | 104/104 upstream tests passed after compiling the matching source tests with esbuild in a temporary folder. This includes mocked wallet, recovery, checkout, sign, theme and moderation tests |
| Advisory searches | No matching SDK advisory returned by [OSV](https://osv.dev/list?q=%40markee_team%2Fsdk), [GitHub](https://github.com/advisories?query=ecosystem%3Anpm+%40markee_team%2Fsdk) or npm bulk advisory lookup. npm also returned no matches for the existing React chain or the checked React DOM, viem, wagmi and RainbowKit versions. This is a point-in-time dependency check, not a guarantee against compromise |
| Lockfile drift | `@graphql-mesh/cli`'s optional dev-only Git dependency `uWebSockets.js` changed from 20.69.0 (`dddd8ffd`) to 20.72.0 (`c452ac24`), marked `requiresBuild`. It is outside Markee's dependency tree. Review separately or exclude the unrelated diff. npm/OSV name queries do not establish the safety of a Git revision |

**Bundle SHA-256**

- `dist/react.js` — `4d430f7b4522c41750ebede0551cc71b280e034cbc319b78598d0c1e99928090`
- `dist/index.js` — `e1b0bbe8ba822a2f47bc872e4d3c909912ba29666fc997b19a055af043f0af56`

Keep the version pinned and use a frozen lockfile in CI. [Subsequent source changes](https://github.com/1Hive/markee/compare/ea4b4500f33edad4a8f4c22daa7b9eeb4bb67e44...be0ffe956551c21e94bb533ce028e5257dca4362) adjust Safe recovery record versions, failed batch messaging and Rabby guidance. Those changes were absent from the installed JS. Test failed batches and pending proposals before enabling Safe workflows. Avoid signing on the strength of an explanation for a failed simulation alone.

### Separate issue in the host app

Gyralis already uses **Next.js 14.2.35**, an [unsupported release line](https://nextjs.org/support-policy). npm's bulk lookup returned **26 version matches** across 3 critical, 9 high, 12 moderate and 2 low advisories. They predate this integration in the dependency graph. The critical advisories concern [Windows hosting](https://github.com/advisories/GHSA-p293-qw3h-jr36) and the image optimizer's handling of [AVIF](https://github.com/advisories/GHSA-2xp9-vwfh-vxw4) and [SVG](https://github.com/advisories/GHSA-2464-fhr4-w9xw). Exposure depends on deployment, libraries and features. I did not find a locked `sharp` package or verify the production image service. Also review [Server Components availability](https://github.com/advisories/GHSA-8h8q-6873-q5fj). Prioritize a supported, patched Next release and verify the deployed runtime. These counts do not establish exploitation or a breach.

## 3. Connections, privacy and rendering

The [client](https://github.com/1Hive/markee/blob/ea4b4500f33edad4a8f4c22daa7b9eeb4bb67e44/packages/sdk/src/client.ts) defaults to `https://www.markee.xyz/api/sdk/v1`. Fetch uses `credentials: "omit"`. The service still sees network metadata such as the visitor IP, origin and user agent. The snapshot response allowed cross-origin reads. Never put secrets into placement, theme, page URLs or messages.

| Trigger | Traffic and data |
| --- | --- |
| Sign mount | `GET snapshot` includes board, chain, moderation policy and SDK version. The sign sends no connected account. It refreshes every 60 seconds by default, minimum 10 seconds. Timed refreshes pause in hidden tabs. Remounting starts a new request |
| Visible winner | `POST views` includes entry address, displayed message, page **origin** and moderation policy. The body omits the page path and connected wallet. The [view handler](https://github.com/1Hive/markee/blob/ea4b4500f33edad4a8f4c22daa7b9eeb4bb67e44/frontend/app/api/views/route.ts) uses IP and address for one-hour deduplication and tracks host counts. The [SDK observation record](https://github.com/1Hive/markee/blob/be0ffe956551c21e94bb533ce028e5257dca4362/docs/reports/2026-11-25-sdk-integration-audit.md) separately describes origin, version, board and last-seen data for 90 days. This does not establish retention for all logs |
| Optional site verification | `POST sites/verify` includes placement and supplied URL. Markee fetches that page and can publish the association. Omitting `siteUrl` disables automatic registration. **It does not disable view reporting** |
| Opening the modal | Fetches `checkout/config` and another snapshot. With a selected provider, the snapshot can include the user's account in the query string. The modal listens for chain/account changes and checks the provider about every two seconds. Local provider checks are distinct from API polling |
| Typing | `POST moderation/check` can send the draft message and policy after a 400 ms pause, **before publication or signature**. Explain this at the editor. Submitted on-chain message and name can remain public in transaction history after edits or flags |
| Review and payment | `POST prepare` sends account, placement, action, amounts and text where applicable. `POST verify` sends the prepared ID and transaction hash, with additional step or batch data when needed. Pending Safe proposals can trigger execution lookups |
| Other flows | Hosted checkout applies to eligible sale boards. This rental requires a wallet and checkout config returned disabled. The SDK also supports community administration, typed-data signatures, bridge status and checkout sessions. They are outside the requested placement. Safe, BaseScan and Markee links can open external pages |

**Local checks.** With a mocked browser, SDK fetch and captured snapshot, the sample produced one snapshot, two site verification attempts and one view after intersection, with zero wallet requests before interaction. Its checksummed input and the lowercase API board produced different registration keys. Display-only with no `siteUrl` produced the snapshot and view only. These tests sent no real views or registrations.

**Storage.** Recovery uses same-origin localStorage under `markee:sdk:v2:wallet-recovery:` and `markee:sdk:v1:pending:` with the API URL. Expect account, action, review, message, transaction data, batch identifiers or hashes. The default can also resume records from `https://staging.markee.xyz/api/sdk/v1`. Other flows may store checkout capability tokens or admin signatures. Restrict same-origin scripts and error logging. Preserve pending records until reconciled. Clearing browser data cannot cancel a payment or stop a flow.

**Rendering risk.** The [sign](https://github.com/1Hive/markee/blob/ea4b4500f33edad4a8f4c22daa7b9eeb4bb67e44/packages/sdk/src/sign.ts) and [modal](https://github.com/1Hive/markee/blob/ea4b4500f33edad4a8f4c22daa7b9eeb4bb67e44/packages/sdk/src/modal.ts) use open Shadow DOM with HTML templates. Normal message text is escaped. Shadow DOM isolates styles but grants no security boundary. The client casts successful JSON to its expected type without full runtime validation. For example, the sign assumes numeric views when constructing markup. A malformed or compromised API response has more control than ordinary message text. There is no evidence here that an ordinary board poster can execute script.

The supplied policy checks profanity and leaves the optional link, address and ENS filters off. Scam and phishing checks are part of the documented automatic service. Both the supplied and stricter policies returned a visible winner, with automatic moderation enabled. Board flags apply to embeds. Markee-site-only flags can differ. A null moderation result produces an unavailable notice. A flagged winner can remain in the DOM under blur, and the sign relies on the `moderated` field being present. For hard exclusion, render only explicitly approved, fresh, validated data as plain React text. Reject missing, stale, disabled, unknown or flagged moderation and display a neutral fallback. Add a local off switch.

**Privacy choice.** The display-only setting suppresses the built-in payment action and price. It keeps network requests. If visitors must make no third-party requests before consent, defer mounting or use a cached, server-fetched public snapshot with no forwarded cookies, credentials, wallet or visitor IP. Validate the board, chain, strategy, content, timestamps and types. Render only the fields needed. A server-rendered replacement will not reproduce the SDK's visitor view accounting. Never synthesize views.

## 4. Payment controls before release

**High impact if the API or host is compromised.** The same remote service supplies the review and wallet request. The SDK rechecks account, chain, expiry and pending state. It can request a chain switch and forwards prepared destinations, calldata, value and prerequisite calls. It does not independently reconstruct the intended transaction from the board and user's input. The [server code](https://github.com/1Hive/markee/blob/be0ffe956551c21e94bb533ce028e5257dca4362/frontend/lib/sdk/transactions.ts) simulates transactions and binds preparations to later verification. That helps detect discrepancies after submission. It cannot reverse an unwanted wallet approval. Loading the sign by itself did not trigger a payment.

1. **Reuse the selected wallet.** Gyralis already has RainbowKit, wagmi, viem and Base. Pass a `wallet` adapter returning the active connector's EIP-1193 provider via `getProvider`, and coordinate `connect` with the host's wallet UI. The sample omits this, allowing separate injected-wallet discovery via EIP-6963 or `window.ethereum`. Match the current Gyralis account and chain before each review and submission.
2. **Enforce intent before the wallet opens.** Prefer a controlled flow via `onOpen` and the headless `MarkeeClient` when independent checks are required. Pin HTTPS API origin, board, chain 8453 and expected beneficiary. Decode every transaction and nested call against the permitted operation. Compare recipients, method, spender, rate, message, buffer, ETH value and gas against explicit local limits. Reject unexpected calls and any unreviewed change to the beacon or payout routing. A destination-only check misses nested operations. Display a locally derived review and simulate independently.
3. **Limit approvals.** New rentals can require Superfluid Host `batchCall` for CFA CREATE rights and ETHx buffer approval before `createMarkeeAndStream`. The [authorization builder](https://github.com/1Hive/markee/blob/be0ffe956551c21e94bb533ce028e5257dca4362/frontend/lib/superfluid/streaming.ts#L379-L394) keeps existing rights and a larger pre-existing flow allowance. Recheck permissions when a user approves but cancels the purchase, and after stopping. Offer a way to review or revoke unnecessary approvals.
4. **Handle every wallet path.** Direct wallets may need a separate prerequisite, then fresh preparation and confirmation. EIP-5792 wallets may use an atomic batch. Rabby Safe proposals can use MultiSend via delegatecall. Support only flows you can decode and test. Disable unreviewed paths. Do not retry an ambiguous submission without checking its status.
5. **Verify outcomes.** `submitted`, a proposal, an approval or a batch ID does not prove a rental. Wait for the final `confirmed` event, check the Base receipt and actual stream, and distinguish a prerequisite from the purchase. A blocked frontend should still leave users with instructions for checking and stopping existing flows. Monitor board admin, beneficiary, factory settings and beacon changes.

## 5. Gyralis integration and customization

The current [LoopsMarkee](../components/loops/loops-markee.tsx) preview contains placeholder views and a fixed ETH amount. [RightSide](../components/participation/right-side.tsx) mounts it conditionally through [ParticipationShell](../components/participation/participation-shell.tsx). Replace the placeholder metrics when integrating. Mount a controlled modal outside the collapsible rail so closing the rail does not interrupt review or recovery.

- **TypeScript.** The supplied import produced TS2307 under the repository's [current configuration](../tsconfig.json). The SDK exposes `./react` through package exports. Using `"moduleResolution": "bundler"` with the existing ES module setting resolved the snippet and the example below. The unchanged project produced no TypeScript diagnostics under either resolution mode. [Next config](../next.config.mjs) ignores build type errors, so keep an explicit typecheck in CI. See [TypeScript module resolution](https://www.typescriptlang.org/tsconfig/moduleResolution.html).
- **Runtime.** The project declares Node 24.x and pnpm 10.30.3, while `.nvmrc` specifies Node 18.16.0, below the SDK minimum. This review ran on Node 20.19.5 with pnpm 8.7.6 available. Align development and CI with the project's declared tools, and check lockfile compatibility before upgrading it.
- **Theme.** The supplied `system` follows the OS. Use the resolved next-themes value to follow Gyralis's explicit light/dark choice. The SDK accepts font stack, paired colors, radii from 0–48 px, hover background and hover logo. Outer classes size the wrapper. Shadow DOM limits external Tailwind styling. The sign has a 104 px minimum height versus the 90 px mock. Test mobile width, long text, contrast, keyboard focus and reduced motion. Review CSP for Markee API connections, embedded data images and scoped styles. Avoid broad script exceptions.
- **Verification.** Remove the placeholder URL. If public attribution is wanted, use a final same-origin HTTPS page that actually hosts the sign. On 23 December both [the leaderboard](https://www.gyralis.xyz/leaderboard) and [loops](https://www.gyralis.xyz/loops) returned 200 without a matching marker. The [root provider](../components/providers/root-provider.tsx) initially gates most routes and the rail may be closed. The adapter returned a hidden marker in an isolated server render, with a React 18 layout-effect warning. Check the deployed raw HTML. Where necessary, emit a stable `<span hidden data-markee-address="0x207e262B9eeF44A29c124d7B61Eb0f99374184A3"></span>` on that page outside client-only gates. Then use `onSiteVerification` or a deliberate one-time `verifySite` from the public origin. Avoid automatic registration on every rail remount. See [site verification](https://github.com/1Hive/markee/blob/be0ffe956551c21e94bb533ce028e5257dca4362/frontend/lib/sdk/site-verification.ts).

### Suggested display-only starting point

This example enables all four optional filters, leaves registration off and has no wallet button. It still reports views. The chosen colors and sizing are illustrative. The [SDK README](https://github.com/1Hive/markee/blob/ea4b4500f33edad4a8f4c22daa7b9eeb4bb67e44/packages/sdk/README.md), [option types](https://github.com/1Hive/markee/blob/ea4b4500f33edad4a8f4c22daa7b9eeb4bb67e44/packages/sdk/src/types.ts) and [API guide](https://github.com/1Hive/markee/blob/be0ffe956551c21e94bb533ce028e5257dca4362/docs/sdk/implementation.md) cover additional actions.

```tsx
"use client"

import { MarkeeSign } from "@markee_team/sdk/react"
import { useTheme } from "next-themes"

export default function SiteMarkee() {
  const { resolvedTheme } = useTheme()
  return (
    <section aria-label="Paid community message" className="w-full max-w-[339px]">
      <p>Paid community message</p>
      <MarkeeSign
        placement={{
          kind: "board",
          chainId: 8453,
          address: "0x207e262B9eeF44A29c124d7B61Eb0f99374184A3",
        }}
        showAction={false}
        refreshIntervalMs={60_000}
        moderation={{
          version: 1,
          rules: { profanity: true, links: true, addresses: true, ens: true },
        }}
        theme={{
          mode: resolvedTheme === "dark" ? "dark" : "light",
          fontFamily: "var(--font-sans), system-ui, sans-serif",
          radius: 16,
          cardRadius: 12,
          controlRadius: 8,
          colors: { primary: "#1ce783", primaryText: "#10231b" },
          sign: { hoverLogo: false, hoverBackground: false },
        }}
      />
    </section>
  )
}
```

For an interactive sign, enable the action and use `onOpen` to control the next step. The built-in modal opens by default if no callback is supplied. `allowedStrategies` concerns platform activation and cannot convert this rental to a one-time sale. Changing the beneficiary requires a board administration transaction. Theme and site registration never change where funds go.

## Summary and limits

- **Package** — matched signed registry artifacts and reproducible JS builds. No known advisory found for beta.26. Keep it pinned.
- **Board** — the 62% stream was active. Confirm the intended treasury and address the shared single-key control before scaling revenue.
- **Display** — choose a visitor privacy policy, label paid content, use all four filters and handle unavailable data. Fix TypeScript resolution and verify the actual public page.
- **Payments** — defer until wallet intent checks, approval review, recovery and exit paths have been tested. Address the existing unsupported Next.js release separately.

This was a focused integration review using public data, published source, installed artifacts, read-only contract calls, local tests and mocked interactions. It did not include a production build with a mounted sign, a live wallet session, a full application dependency audit, server access, penetration testing or a formal smart-contract audit. Public backend source may differ from production. No site registration, view submission, signature, approval, payment, deployment or application configuration change was made.
