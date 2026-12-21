# Design: spending-limited agent wallets + x402/MPP seller kit + payments dashboard

Working name: **Leash** (placeholder, easy to change).
Hackathon: Stellar Hacks: Full Orbit. Submission closes **29 Dec 2026, night (30 Dec 01:30 IST)**.
Spike results this design builds on: [`spike/FINDINGS.md`](../spike/FINDINGS.md).

## 1. Intent

AI agents can now pay for APIs on Stellar over x402 and MPP. Two things are missing:

- **For the person who runs the agent:** there is no simple way to hand an agent money with hard limits.
  If the agent's key leaks or the agent loops, it can drain the wallet.
- **For the API seller:** accepting x402 and MPP means wiring two SDKs, and there is nowhere to see what was earned,
  from which agents. Public trackers also don't cover x402/MPP volume on Stellar (the organizers list this as a gap).

Leash closes the loop in one product:

> **Agent wallet** (on-chain daily budget) → **Seller kit** (accept x402 + MPP) → **Dashboard** (spend, revenue, network numbers)

The demo story judges see: an agent with a 2.5/day budget calls a paid API, pays twice, and the third payment is
blocked **by the chain**, not by our code; the seller watches revenue arrive live.

**Why we're building it:** to place in the top 10 (aiming top 3) by shipping something judges can clone, run
with one command and verify on-chain. Judging: working product 30, innovation 25, market fit 25, code quality 20.

## 2. Goals, non-goals, anti-goals

**Goals**
1. Agent wallet: an OpenZeppelin smart account where the owner key has full control and the agent key can only
   transfer one token, capped per day by the on-chain spending-limit policy.
2. Agent SDK: `wallet.fetch(url)` that handles HTTP 402 automatically over x402, and checks remaining budget first.
3. Seller kit: Express middleware that puts a route behind payment, accepting **x402** (including from limited agent
   wallets) and **MPP charge** (from ordinary G wallets), in any SEP-41 token.
4. Leash facilitator: x402 verify/settle that accepts smart-account payers with policies (the gap the spike found).
5. Dashboard: agent view (budget, spend, blocked attempts), seller view (revenue, payers, per-request log),
   network view (x402/MPP volume on Stellar).
6. Everything verifiable: every number links to a transaction on stellar.expert.

**Non-goals**
- A new payment protocol. We use x402 and MPP as they are.
- Mainnet money. Testnet is the demo network; mainnet is read-only (network tracker).
- MPP sessions/channels, passkey owner login, cross-chain, mobile.

**Anti-goals** (failure even if it technically works)
- A demo that needs manual steps (faucets, browser wallets, API keys) before it shows anything.
- Numbers on the dashboard that judges can't trace to a transaction.
- Presenting it as "another x402 paywall" (listed by organizers as already built many times). The pitch leads
  with the limited agent wallet and the facilitator that accepts it.
- Weakening the facilitator's safety checks to make payments pass.

## 3. Constraints

- 8 days, one builder with AI assistance. Work done during the hackathon only.
- Testnet: Protocol 30, `@stellar/stellar-sdk` 17.x, Node ≥ 22.12. Rust/Stellar CLI not installed and not needed:
  we use deployed contracts only (stellar-accounts v0.8.0 account WASM, Ed25519 verifier, spending-limit policy).
- Stellar RPC keeps about a week of events; the indexer must run continuously or backfill from our own records.
- Smart Account Kit is unaudited; testnet and small values only (say so in the README).
- `@stellar/mpp` 0.7.1 needs `mppx@^0.6.29` and `--legacy-peer-deps` (peer conflict with viem).

## 4. Approaches considered

| | Approach | Trade-off | Decision |
|---|---|---|---|
| A | Network tracker only | Unique and small, but nobody *uses* it; weak market fit | Rejected as the whole product; kept as one view |
| B | Our own payment protocol | Competes with x402/MPP, judged as already built, security risk in 8 days | Rejected |
| C | Seller kit (x402 + MPP) + dashboard + tracker | Real users, keeps the tracker | Chosen, then extended with D |
| D | Add agent wallet with spending limits | Completes the loop; strongest demo moment; more work | Chosen (user's call) |

**Spike-driven changes to C+D:**
- Agents pay over **x402 only**. MPP charge rejects contract payers (`@stellar/mpp` verifies G-key signatures).
  The seller kit still accepts MPP from ordinary wallets.
- We ship **our own facilitator**, because standard `@x402/stellar` facilitators reject any non-`transfer` event
  (the policy emits one) and cap fees at 0.005 XLM (limited-wallet payments cost ~0.029 XLM).

## 5. The design

### 5.1 Repository layout (TypeScript, npm workspaces)

```
leash/
  packages/
    wallet/        agent wallet SDK: create, add agent rule, sign, budget, fetch-with-402
    seller/        Express middleware (x402 + MPP) + Leash facilitator
    shared/        contract IDs per network, token registry, smart-account signing, types
  apps/
    api/           indexer + REST API (Express; runs locally or as Vercel functions)
    web/           dashboard (Vite + React)
    demo/          demo seller API + scripted demo agent
    mcp/           MCP server: lets Claude pay with the agent wallet
  scripts/setup.ts one-command testnet setup (friendbot, deploy wallet, fund, write .env)
  README.md, AGENTS.md
```

### 5.2 Agent wallet (`packages/wallet`)

Shape proven in the spike:
- Deploy stellar-accounts v0.8.0 account with **owner** Ed25519 key on the Default rule (id 0).
- Owner adds rule `CallContract(token)` with **agent** Ed25519 key + spending-limit policy
  `{ spending_limit, period_ledgers: 17280 }` (one day).
- Warm-up: one small self-transfer at setup so the first real payment doesn't pay one-time storage costs.

API:
```ts
const wallet = await AgentWallet.create({ network, ownerSecret, funderSecret });
await wallet.addAgent({ agentPublicKey, token, dailyLimit });          // owner-signed
const agent = AgentWallet.asAgent({ network, address, agentSecret, ruleId });
await agent.budget();            // { limit, spentToday, remaining } via get_spending_limit_data
const res = await agent.fetch("http://localhost:4021/weather");       // pays on 402, returns response
```
- `fetch`: on 402, read requirements; if `amount > remaining`, throw `BudgetExceededError` with numbers (the chain
  would also block it, but its error is a generic `Error(Auth, InvalidAction)`); else pay via `@x402/stellar`
  client with our `authorizeEntry` override (preimage-v1 digest, AuthPayload map; ~30 lines in the spike).
- Agent attempts (paid, blocked by SDK, blocked by chain) are reported to the API for the agent view.

### 5.3 Seller kit (`packages/seller`)

```ts
app.get("/weather", leash.paid({ price: "0.01", token: "USDC", payTo, accept: ["x402", "mpp"] }), handler);
```
- **x402:** standard 402 challenge; verify/settle through the Leash facilitator (in-process by default, or a URL).
- **MPP charge:** `@stellar/mpp` server, pull mode, for G-wallet payers.
- Every settled payment is written to the API (`POST /payments`) with protocol, payer, amount, token, route, tx hash.

**Leash facilitator** = `@x402/stellar` facilitator with exactly two changes:
1. Events emitted by contracts in an allowlist of known policy contracts (spending-limit policy IDs per network)
   are ignored during event validation. Every other check is unchanged: exactly one transfer event, right asset,
   from, to and amount; no sub-invocations; payer signature present; facilitator not in auth.
2. Fee ceiling raised for smart-account payers (configurable, default 0.05 XLM); G payers keep 0.005 XLM.

Both changes get unit tests, including negative tests (an unknown contract's event is still rejected).

### 5.4 Indexer + API (`apps/api`)

- Postgres tables (PGlite locally, hosted Postgres on the live site; see 5.9): `payments`, `agents`, `attempts`,
  `facilitators`, `cursor`.
- **Own data (exact):** payments reported by the seller kit, attempts reported by agent SDKs. Each row is
  re-checked against the chain (`getTransaction`) before it shows as confirmed.
- **Network data (heuristic):** poll RPC `getEvents` for SEP-41 `transfer` events on tracked tokens
  (USDC, EURC, XLM SAC) and classify:
  - x402 if the transaction source is a known facilitator account (OZ Channels, Coinbase, Vellar, Rail402, Leash),
  - MPP if the source is a known MPP sponsor account,
  from an open, editable `facilitators` list. The UI labels these numbers "detected" and shows the rule.
- Runs on testnet; mainnet polling is enabled when a mainnet RPC URL is configured.
- REST: `/payments`, `/agents/:address`, `/sellers/:address`, `/network/stats`, `/facilitators`.

### 5.5 Dashboard (`apps/web`)

```
┌ Leash ─────────────────────────────── [testnet ▾] ┐
│ Agents │ Sellers │ Network                        │
├───────────────────────────────────────────────────┤
│ Agent CB7Q…  budget 2.50/day  spent 2.00  left 0.50│
│ ▇▇▇▇▇▇▇▇░░  80%                                   │
│ 12:01  paid 1.00  /weather   tx 59ee… ↗            │
│ 12:02  paid 1.00  /weather   tx 755b… ↗            │
│ 12:03  BLOCKED 1.00 (over budget, by chain)        │
└───────────────────────────────────────────────────┘
```
- Agents: budget bar, spend log, blocked attempts.
- Sellers: revenue by day, top payers, per-request log, protocol split (x402 / MPP).
- Network: payments, volume, unique payers and sellers, by facilitator; "How we detect" page.

### 5.6 One-command demo

`npm install && npm run demo`:
1. `scripts/setup.ts` creates testnet keys (friendbot), deploys the wallet, adds a 2.5/day agent rule, funds,
   warms up, writes `.env` (no secrets committed).
2. Starts api, web, demo seller (`/weather`, 1 unit per call).
3. Demo agent calls `/weather` three times: 2 paid, 1 blocked. Dashboard opens at `http://localhost:5173`.

### 5.7 Real AI agent: Leash MCP server (`apps/mcp`)

Decided with the user: the demo agent is a real AI (Claude), not only a script.

- A stdio MCP server built on `packages/wallet`, holding the **agent** key only (never the owner key).
- Tools:
  - `budget()` → limit, spent today, remaining, token.
  - `paid_fetch(url, method?, body?)` → calls the URL; on 402 pays over x402 within budget; returns the response
    plus `{ paid, amount, tx }`, or a clear "over budget: needs X, Y left" error the model can reason about.
  - `list_services()` → the demo seller's paid routes and prices (from a small `/.well-known/leash.json` on the seller).
- Connect: `claude mcp add leash -- npm run mcp` (Claude Code) or the Claude Desktop config shown in the README.
- Demo video: ask Claude "get the weather for Delhi, Mumbai and Pune". It checks its budget, pays twice, and on the
  third call reports that its daily budget is used up. The dashboard shows the same three events live.
- Judges without an MCP client still get the full loop from `npm run demo` (scripted agent). The MCP path is one
  extra command, documented in "How to run".
- Safety: the MCP server never exposes the owner key or a raw signing tool. Budget is enforced twice:
  by the SDK (clear error) and by the chain (cannot be bypassed even if the agent key leaks).

### 5.8 Token

Demo default: **XLM** (native SAC), so `npm run demo` needs no faucet.
USDC works through the same SEP-41 path; README shows how to run with testnet USDC.

### 5.9 Live link (hosted on Vercel, testnet)

Decided with the user: a public live site, alongside the clone-and-run path.

- **What's live:** the dashboard, the API, the demo seller (`/weather`), and a **"Run the agent" button**.
  The button triggers a serverless function that makes one paid call with a shared demo agent wallet.
  The on-chain spending limit is what makes a public button safe: anyone can press it, nobody can spend more than
  the daily budget. Once it's used up, the page shows the block, which is itself the demo.
- **Hosting:** everything on Vercel. Web is static; API, seller and the button are Express on Vercel functions.
- **Database:** Postgres everywhere through Drizzle: PGlite (embedded, no install) for local runs, a hosted
  Postgres (Neon via the Vercel Marketplace) for the live site. One schema, no SQLite/Postgres split.
- **Indexing without a long-running process:** the network view indexes lazily. On a read, if the last poll is older
  than 15 s, the API pulls new `getEvents` since the stored cursor, then answers. Locally the same code runs on a timer.
- **Keeping it alive:** a scheduled run (GitHub Actions, every 30 min) presses "Run the agent" so the live dashboard
  always has recent activity, and tops the demo wallet up from Friendbot when low. Daily budget resets on-chain.
- **Secrets:** owner key stays offline (setup machine only). The live site holds only the demo agent key, facilitator
  key and DB URL, as Vercel environment variables.
- **Needs from the user:** a Vercel account (connected), accepting the Neon Marketplace terms, and a GitHub repo.
- First deploy happens on day 4 (empty dashboard is fine) so hosting surprises show up early, not on day 7.

## 6. Plan by day

| Day | Work |
|---|---|
| 1 (21 Dec) | Spike ✅, design ✅, repo scaffold |
| 2 | `shared` + `wallet` (create, add agent, sign, budget, fetch) with tests |
| 3 | `seller` (x402 + MPP middleware, Leash facilitator) with tests |
| 4 | `api` (own data + chain check) + demo seller/agent + `npm run demo`; first Vercel deploy |
| 5 | `web` dashboard: agent + seller views; **MCP server** (half day) |
| 6 | Network indexer + network view; "Run the agent" button + scheduled keep-alive |
| 7 | README, AGENTS.md, demo video with Claude over MCP, USDC run, mainnet read-only check |
| 8 | Buffer; submit by 29 Dec evening IST |

Cut order if late: network view → keep-alive schedule → MPP in seller kit → USDC run. The wallet → seller → dashboard loop and the
MCP agent are never cut.

## 7. Decided vs left to the builder

**Decided with the user:** approach C+D; network tracker included (cut first); 8-day plan with buffer; pitch leads
with the limited agent wallet; the demo agent is a real AI (Claude) through a Leash MCP server; a public live site on Vercel (testnet).

**Builder's calls (marked, can be changed):** name "Leash"; TypeScript monorepo; Express; Vite + React; Postgres via Drizzle (PGlite locally, Neon live);
XLM as demo token; facilitator in-process by default; fee ceiling 0.05 XLM for smart accounts; Ed25519 owner key
(not passkey) for the demo.

**Left to the builder:** UI styling, chart library, exact table schema, test framework (Vitest assumed).

**Settled during review (builder's calls):**
- Write endpoints (`POST /payments`, `POST /attempts`) take a shared token from `.env`; read endpoints are public.
  Fine for a local/testnet demo; noted in the README.
- Dashboard refreshes by polling the API every 2 s (no websockets).
- Seller and agent pages are public by address; no login.
- Facilitator account list starts with Leash's own facilitator plus accounts observed from public facilitators'
  testnet settlements (e.g. the OZ Channels and Rail402 demos); channel accounts rotate, so the list is data, not code,
  and the network view says "detected via N known accounts".
- Secrets: setup writes keys to `.env` (git-ignored). Key management for production is out of scope and stated so.
