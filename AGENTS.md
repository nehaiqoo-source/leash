# Working on Leash

Notes for coding agents and contributors. The README explains what Leash is; this file is how to work on it.

## Run

```bash
npm install            # Node >= 22.12; postinstall vendors stellar-sdk 15 for @stellar/mpp
npm run demo           # testnet setup + api :4000 + seller :4021 + dashboard :5173 + scripted agent
npm run demo -- --once # exits 0 only on 2 paid + 1 blocked
npm run setup -- --new-agent   # fresh agent rule (full daily budget) on the same wallet
npm run --silent mcp   # MCP server on stdio (agent key only)
```

After `npm install -w <workspace> …` run `node scripts/vendor-mpp-sdk.mjs`: workspace installs drop the vendored SDK.

## Test

```bash
npm test               # unit tests (Vitest project "unit"), no network
npm run test:testnet   # testnet end-to-end (Vitest project "testnet"), minutes, uses Friendbot
npm run typecheck      # tsc for packages, api, demo, mcp, scripts
npx tsc -p apps/web/tsconfig.json
```

Write the failing test first. Unit tests stub the chain; anything touching RPC belongs in a `*.testnet.test.ts`.

## Environment (`.env`, written by setup, git-ignored)

| Key | Meaning |
|---|---|
| `NETWORK`, `TOKEN` | `testnet`; `XLM` or `USDC` |
| `FUNDER_SECRET`, `OWNER_SECRET` | Setup-only keys. Never on a server, never read by the MCP server. |
| `AGENT_SECRET`, `WALLET_ADDRESS`, `AGENT_RULE_ID` | The agent's key, its smart wallet, its rule |
| `SELLER_ADDRESS`, `FACILITATOR_SECRET`, `MPP_SECRET_KEY` | Demo seller |
| `API_URL`, `WRITE_TOKEN`, `SELLER_URL` | Local services; the token guards POST routes |
| `MAINNET_RPC_URL` | Optional: enables the read-only mainnet network view |
| `DATABASE_URL` | Optional: Postgres (Neon); otherwise PGlite in `./.pglite` |
| `LIVE_URL`, `LIVE_WRITE_TOKEN` | The Vercel deployment and its write token (`scripts/vercel-env.sh`) |

The live site's own wallet lives in `.env.live` (`npx tsx scripts/setup-live.ts`), which pushes only the agent, seller
and facilitator keys to Vercel.

## Rules

- Amounts are `bigint` base units (7 decimals) in code; human strings only at the edges. No floats.
- `@x402/*` is pinned to exactly 2.34.0: the facilitator wraps `ExactStellarScheme` internals.
- The facilitator's only relaxations: events from allowlisted policy contracts, and a fee ceiling of 500,000 stroops
  (500,000,000 on testnet, because of its rent spikes) for
  smart-account payers (50,000 for G payers). Don't widen them.
- Testnet is the money network; mainnet is read-only.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Visitors' keys never leave their browser: `apps/web/src/wallet/` may send only public data and agent-key signatures.
  A new outside host needs a line in the CSP in `scripts/vercel-build.ts`.

## Deploy

Vercel builds with `npx tsx scripts/vercel-build.ts` (Build Output API: static dashboard + one bundled function at
`/api`). Env: `DATABASE_URL` (Neon), `WRITE_TOKEN`, `NETWORK`, and the live demo keys. `.github/workflows/keep-alive.yml`
presses "Run the agent" every 30 minutes and tops the wallet up (repo secrets `LIVE_URL`, `WRITE_TOKEN`).
