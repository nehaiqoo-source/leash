# How Leash works

## The wallet

An [OpenZeppelin smart account](https://github.com/OpenZeppelin/stellar-contracts) (stellar-accounts v0.8.0) with two
context rules:

- **Default rule (id 0):** the owner's Ed25519 key. Full control: add or remove agents, change limits.
- **Agent rule (id 1, 2, …):** `CallContract(token)` with the agent's Ed25519 key and the spending-limit policy
  `{ spending_limit, period_ledgers: 17280 }`. The agent can call `transfer` on one token, up to the limit per rolling
  day (17,280 ledgers ≈ 24 h).

When the agent pays, it signs the Soroban auth entry for the transfer. The signature map names the rule it signs
under; the account's `__check_auth` runs the policy, which records the spend and refuses it past the limit
(`Error(Auth, InvalidAction)`).

## Paying (x402)

```
Agent                 Seller (paid middleware)        Leash facilitator          Stellar
  │ GET /weather ───────▶│                                │                         │
  │◀── 402 PAYMENT-REQUIRED (1 XLM to G…, scheme exact)    │                         │
  │ budget() ok? ── read get_spending_limit_data ───────────────────────────────────▶│
  │ sign auth entry for transfer(wallet → seller, 1 XLM)   │                         │
  │ GET /weather + PAYMENT-SIGNATURE ▶│ verify ───────────▶│ simulate ──────────────▶│
  │                      │                                │ (policy event allowed)  │
  │                      │◀── handler runs ── settle ────▶│ submit, fee paid by facilitator
  │◀── 200 + PAYMENT-RESPONSE (tx hash)                    │                         │
```

The agent SDK (`packages/wallet/src/agent.ts`) checks the remaining budget first, so an over-budget call fails with
`BudgetExceededError` before anything is signed. If that check is skipped or races another call, the chain refuses,
and the SDK reports `ChainRejectedError`. Every attempt (paid, blocked by the SDK, blocked by the chain, failed) is
reported to the API.

## Why a custom facilitator

The reference x402 facilitator (`@x402/stellar` `ExactStellarScheme`) simulates the payment and rejects it if the
simulation emits any contract event other than the token's `transfer`. A limited wallet's payment also emits the
spending-limit policy's event, so it is rejected with `event_not_transfer`. `createLeashFacilitator` wraps that one
check: events from an allowlist of known policy contracts are dropped before validation; everything else is checked
exactly as before. It also raises the fee ceiling for smart-account payers to 0.05 XLM, or 50 XLM on testnet where rent can spike (their auth costs more), and
keeps 0.005 XLM for ordinary accounts.

## Selling (x402 + MPP)

`paid({ price, token, payTo, facilitator, mpp })` answers an unpaid request with a 402 that offers both x402
(`PAYMENT-REQUIRED`) and MPP (`WWW-Authenticate`). A request with `Authorization: Payment …` goes to MPP
(`@stellar/mpp` charge), everything else to the x402 middleware. Settled payments are reported with their tx hash;
the API marks them confirmed only after `getTransaction` returns SUCCESS.

## The dashboard and the network view

The API stores reported payments and attempts (Postgres via Drizzle: PGlite locally, Neon on Vercel) and serves the
agent page (live budget from the policy contract, attempt log) and the seller page (revenue, protocol split, payers).

The network view is separate and heuristic: it reads Horizon operations of each account in
`data/facilitators.json`, and counts each successful token transfer in a transaction that account sent as one
payment. It polls at most every 15 s, lazily on request (serverless has no timers), and serves the stored numbers
marked stale when Horizon is down.

## The live site

One Vercel deployment: the dashboard as static files and one function at `/api` that also mounts the demo seller at
`/api/seller` and the "Run the agent" button at `/api/run-agent` (one run per 10 s across all instances, via an
atomic insert in Postgres). The live demo wallet has its own owner, kept offline; the function holds only the agent,
seller and facilitator keys.

## Wallets made on the site

`/wallet` runs the owner side of `@leash/wallet` in the visitor's browser: Friendbot funds a fee account, the browser
deploys the wallet, adds the agent rule, funds it and makes the warm-up transaction. Progress is saved after every step, so
an interrupted setup continues. Changing the limit makes a new agent key and removes the old rule.

"Run 6 attacks" calls `tryAttack` from `@leash/wallet` for each attack: build the call, sign its auth entry with the agent key,
simulate it with the signature enforced, and read the contract's error code from the diagnostic events. Nothing is submitted.
A network failure is shown as "No answer", never as a refusal.

The API accepts these wallets without a write token, trusting two things only:

- `POST /api/wallets` must be signed by the agent key, and the API reads the rule from the chain: that same key, one known
  token, our spending-limit policy. The limit on the dashboard comes from the chain, not from the request.
- `POST /api/wallets/attempts` must be signed by that agent's key, be fresh, and pass a daily cap per wallet. A replay is
  ignored. An agent reports its own attempts, so a report is its word; the transaction link is the proof of a payment.

Because keys live in the page, the site sends a Content-Security-Policy that allows only its own scripts and connections to
itself and Stellar testnet. `/leash-mcp.mjs` is the MCP server bundled into one file; it runs on the visitor's computer and
gets the agent key only.
