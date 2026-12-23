# Leash

<img src="brand/leash-logo.png" alt="Leash logo" width="480">

**Give an AI agent a Stellar wallet it cannot overspend.**

Leash is a smart-contract wallet for AI agents with a daily spending limit enforced on-chain, plus everything needed
to use it for real: an x402 facilitator that accepts these wallets, a seller kit that takes x402 and MPP payments,
a dashboard, and an MCP server so Claude can pay for APIs with it.

- **Try it (testnet):** https://leash-flame.vercel.app/wallet
- **Demo video (2 min):** https://youtu.be/gKmsZQXc0dU
- **Repo:** https://github.com/nehaiqoo-source/leash

[<img src="brand/leash-thumbnail.png" alt="Watch the demo video: stolen AI key, 6 attacks, 0 got through" width="640">](https://youtu.be/gKmsZQXc0dU)

## The problem

Agents can now pay for APIs on Stellar over [x402](https://x402.org) and MPP. Handing one a funded key is risky: if the
key leaks or the agent loops, the wallet drains. And sellers have nowhere to see what agents paid them.

Leash puts the limit where it can't be argued with. The agent's key is a signer on an
[OpenZeppelin smart account](https://github.com/OpenZeppelin/stellar-contracts) with a spending-limit policy:
2.5 XLM a day, rolling. Our SDK checks the budget before signing so the agent gets a clear message, and if anything
gets past that (a leaked key, a bug, a race), the contract refuses the transfer.

One catch made this a bigger project than a wallet: **standard x402 facilitators reject these payments**. The
spending-limit policy emits its own contract event during the transfer, and the reference facilitator treats any
non-transfer event as suspicious (`event_not_transfer`). So Leash ships its own facilitator that allows events from
a short allowlist of known policy contracts and nothing else.

## Who it's for

- **People running agents** who want to give them money with a hard cap.
- **API sellers** who want to accept x402 and MPP in one middleware and see who paid them.
- **Anyone curious about x402 on Stellar:** the network view counts payments made through known facilitators.

## Try it in the browser

Open [My wallet](https://leash-flame.vercel.app/wallet) on the live site. Nothing to install, no sign-up, testnet only:

1. Pick a daily limit and press **Create wallet**. Your browser deploys your own smart wallet in about 40 seconds.
2. **Buy a weather report** pays 1 XLM over x402, until the daily limit is used up.
3. **Run 6 attacks** plays someone who stole the agent's key and skips all our checks. The wallet contract answers each one
   (see [What a stolen agent key can do](#what-a-stolen-agent-key-can-do)).
4. **Connect Claude** gives you two commands that hand the agent to Claude, without cloning this repo.
5. **Owner controls** change the limit or switch the agent off, which removes its rule from the chain.

The owner, funder and agent keys are made in the browser and stay there; the API gets only public data, signed by the agent
key and checked against the wallet's rule on-chain.

## How to run

This runs the whole stack on your machine.

Needs Node 22.12 or newer. Everything runs on Stellar testnet; setup creates and funds its own accounts with Friendbot.

```bash
git clone https://github.com/nehaiqoo-source/leash && cd leash
npm install
npm run demo
```

`npm run demo` creates the testnet accounts, deploys the smart wallet, adds an agent rule with a 2.5 XLM/day limit,
starts the API (:4000), the demo seller (:4021) and the dashboard (:5173), then has the agent buy the weather three
times at 1 XLM each:

```
✓ Delhi: 33°C rain — paid 1 XLM tx 04dc6d77…
✓ Mumbai: 35°C windy — paid 1 XLM tx 26871524…
✗ Pune: blocked: over budget (needs 1, 0.4999999 left today)

2 paid, 1 blocked.
Dashboard: http://localhost:5173/agents/C…
```

Keys go to `.env` (git-ignored). Run it again the same day and setup adds a fresh agent rule so you see the same story.

### Let Claude pay

The MCP server gives Claude three tools: `budget`, `paid_fetch` and `list_services`. It holds only the agent key.
With `npm run demo` running in another terminal:

```bash
claude mcp add leash -- npm run --silent mcp --prefix "$PWD"
```

Then ask Claude: *"Get the weather for Delhi, Mumbai and Pune."* It checks its budget, pays twice, and on the third
city reports that its daily budget is used up. The dashboard shows the same three events. For a fresh daily budget
first, run `npm run setup -- --new-agent`.

For Claude Desktop, add this to `claude_desktop_config.json`:

```json
{ "mcpServers": { "leash": { "command": "npm", "args": ["run", "--silent", "mcp", "--prefix", "/path/to/leash"] } } }
```

### Tests

```bash
npm test               # 153 unit tests, no network
npm run test:testnet   # end-to-end on testnet: wallet, facilitator, x402 + MPP seller, demo (slow)
npm run typecheck
```

## Proof on testnet

Live demo wallet `CB54DJCDTW5N4DPMEWWU2AILS44JIFDWIHDWWKITHWTXKN3GUR6O4NVJ`
([contract](https://stellar.expert/explorer/testnet/contract/CB54DJCDTW5N4DPMEWWU2AILS44JIFDWIHDWWKITHWTXKN3GUR6O4NVJ)):

| Step | Transaction |
|---|---|
| Deploy the smart wallet | [c9a5d0c2…](https://stellar.expert/explorer/testnet/tx/c9a5d0c2a5bab9a8ef5d71e223d71bb4e86b49f13b4b67989e84a8168b1d88c4) |
| Add the agent rule (2.5 XLM/day spending limit) | [d0ab02f8…](https://stellar.expert/explorer/testnet/tx/d0ab02f84a29f63d33122afa0b955129529ffe776ab4a3b828b4807c550071af) |
| Agent pays 1 XLM over x402 (Delhi) | [7b8195c7…](https://stellar.expert/explorer/testnet/tx/7b8195c71cbcc25dfc1896baabd45f71c074bbbf84eabb2bd8537e0b37e4af78) |
| Agent pays 1 XLM over x402 (Mumbai) | [3fc5110f…](https://stellar.expert/explorer/testnet/tx/3fc5110f0c57ab01e8ea30bde5cd46a3f35515de1a4088f833e86947ae0086d1) |
| Third call | Blocked: 0.4999999 XLM left. No transaction: the SDK refuses to sign. |

The MCP server's tools, called over stdio by an MCP client (local demo wallet `CB6RHIWI…QXHJ`):
[4bba88c0…](https://stellar.expert/explorer/testnet/tx/4bba88c0bc3396784c4eb7d927b1f76ab7771c57c7d4f252286130e7efd1b304),
[5ba68ad9…](https://stellar.expert/explorer/testnet/tx/5ba68ad978600c8553a64468ad4c05a5ae41c90a40669198b71c216729ca4f9f).

USDC, same wallet and flow (`npm run demo -- --once --token USDC`, agent rule 2.5 USDC/day, testnet USDC from Circle):
[732d8a83…](https://stellar.expert/explorer/testnet/tx/732d8a83abdc2136997fafe85d5d834cf1978ce99648ffa9cf6293d42db15f8f)
(Delhi, 1 USDC),
[a3592e16…](https://stellar.expert/explorer/testnet/tx/a3592e16165c415a20446fe546391700bb7e86a9c2437a2f95f33cfb4b6a0aaf)
(Mumbai, 1 USDC), then Pune blocked with 0.4999999 USDC left.

The chain enforces the limit on its own: `packages/seller/src/paid.testnet.test.ts` skips the SDK's budget check and
the third payment is refused by the wallet contract (`Error(Auth, InvalidAction)`), so no transaction is ever sent.

Contracts used (testnet): smart account WASM `c514d35e…b9e1` (OpenZeppelin stellar-accounts v0.8.0), Ed25519 verifier
`CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4`, spending-limit policy
`CC3CEYQAP6NPNFIYSWL5MVZRCPJZGWX4XO7WDEJOUVGO2FZX5OONYPA5`, XLM SAC `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`.

## What's in the repo

| Path | What it does |
|---|---|
| `packages/wallet` | Owner side (deploy, add an agent with a daily limit, fund) and agent side (`Agent.fetch`: pays x402 within budget, reports every attempt). |
| `packages/seller` | `paid()` Express middleware for x402 and MPP, and `createLeashFacilitator()`, the facilitator that accepts smart-account payers. |
| `packages/shared` | Networks, amounts (bigint base units, no floats), smart-account auth signing. |
| `apps/api` | Express + Drizzle (PGlite locally, Neon live). Stores payments and attempts, confirms them on-chain, indexes the network. |
| `apps/web` | The dashboard: agent, seller and network views. |
| `apps/mcp` | The MCP server for Claude. |
| `apps/demo` | Setup, the demo seller (`/weather`) and the scripted agent. |

How the pieces fit: [docs/how-it-works.md](docs/how-it-works.md).

## The network view is a heuristic

The Network tab counts x402 payments by reading the transactions sent by known facilitator accounts
(`data/facilitators.json`): today Leash's own facilitators and the two Stellar signers that x402.org publishes.
Payments through facilitators not on the list are not counted, so the totals are a floor. MPP payments appear only
when a Leash seller reports them. Amounts in different tokens are never added together.

**Mainnet:** the view can run read-only on mainnet (`MAINNET_RPC_URL`), but there is nothing to show yet: the
x402.org signer accounts don't exist on mainnet (Horizon returns 404 for both), and we know of no public mainnet
x402 facilitator account on Stellar. That is a list problem, not a code problem: add an account and it gets counted.

## What a stolen agent key can do

`packages/wallet/src/attacks.ts` signs these calls with the agent's key and has the network run them against the wallet
contract. They are simulated with signatures enforced and never submitted, so there are no transaction links.

| Attack | The contract's answer |
|---|---|
| Pay out more than the daily limit | Refused, `SpendingLimitExceeded` (#3221) |
| Approve a thief to withdraw the token later | Refused, `NotAllowed` (#3223) |
| Approve a thief to withdraw another token (USDC) | Refused, `UnvalidatedContext` (#3002) |
| Raise its own daily limit | Refused, `UnvalidatedContext` (#3002) |
| Add its own key as a second owner | Refused, `UnvalidatedContext` (#3002) |
| Sign under the owner's rule | Refused, `UnvalidatedContext` (#3002) |

`attacks.testnet.test.ts` checks each answer, then makes the same six calls with the owner's key and checks that they are
accepted, so it is the agent's rule that stops them and not a badly built call.

**What it can still do:** spend up to the daily limit each day, on anything, until the owner switches the agent off. The rule caps
how much leaves the wallet, not who gets it. The same goes for an agent tricked by a malicious page.

## Limits

- **Testnet only.** Don't put real money in it.
- **Unaudited contracts.** The OpenZeppelin smart-account contracts and the Smart Account Kit are not audited.
- **Owner keys are kept simply.** A wallet made on the site keeps its keys in the browser's local storage; one made by
  `npm run setup` keeps them in `.env`. Fine for test money; real use needs passkeys or a hardware key. The live site's
  server never has an owner key.
- **Testnet storage fees can spike.** Soroban rent climbs steeply once the network's stored state passes its target. On
  22 Dec 2026 testnet was past it (7.06 of 7 GB) and a payment that had cost 0.03 XLM in fees cost 4.5 XLM, then over
  10; the next day it was back under 0.02. Our facilitator therefore pays up to 50 XLM a payment on testnet, where XLM
  is free, and up to 0.05 XLM on mainnet. Above that it refuses to settle and no money moves.
- **Agents pay over x402 only.** MPP rejects contract payers ("contract authorizers cannot be verified off-chain"),
  so the seller kit accepts MPP from ordinary G wallets, and MPP rows show no payer.
- **mppx client quirk.** A 402 from `paid()` carries both the x402 `PAYMENT-REQUIRED` header and MPP's
  `WWW-Authenticate`. The `mppx` client tries to parse any `PAYMENT-REQUIRED` header as EVM x402 and throws, so an MPP
  client has to strip that header first (see `packages/seller/src/mpp.testnet.test.ts`).
- **USDC:** run end to end on testnet only through the local demo (proof above); the live site and the keep-alive
  run use XLM. Getting testnet USDC is manual: `npx tsx scripts/fund-usdc.ts`, the
  [faucet.circle.com](https://faucet.circle.com) step, then the script again. A seller's G account needs a USDC
  trustline, which setup adds by making a fresh seller account.
- Write endpoints take a shared token, or the agent's signature for wallets made on the site; read endpoints and agent/seller pages are public by address.

## What the spike found

Before building, a throwaway spike (`spike/`) checked the risky parts on testnet:
smart accounts can pay over x402 (the client has an `authorizeEntry` override for C accounts); the spending limit
only works on a `CallContract(token)` rule; standard facilitators reject limited wallets (`event_not_transfer`); a
limited wallet's later payments cost about 0.029 XLM in fees, above the reference facilitator's 0.005 XLM ceiling, so
ours allows up to 0.05 XLM for smart accounts (more on testnet, see Limits); and a wallet's first payment is pricier (storage), so setup sends a
1-stroop warm-up. Details: [spike/FINDINGS.md](spike/FINDINGS.md).

## License

MIT
