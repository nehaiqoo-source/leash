# Demo video plan (under 3 minutes)

Before recording: `npm run setup -- --new-agent` (fresh budget), then `npm run demo` in one terminal and leave it
running. Open http://localhost:5173 and the live site in two tabs. Have Claude Code open with the Leash MCP added.

| Time | Show | Say |
|---|---|---|
| 0:00–0:20 | README top / live site | "Agents can pay for APIs on Stellar now. Giving one a funded key is risky: if it leaks or loops, the wallet drains. Leash gives an agent a wallet it cannot overspend." |
| 0:20–0:45 | Agent page: the budget bar at 0 | "This is a smart-contract wallet. The agent's key can spend 2.5 XLM a day. The limit is in the contract, not in our code." |
| 0:45–1:30 | Claude Code: "Get the weather for Delhi, Mumbai and Pune." | Let Claude check its budget, pay for Delhi and Mumbai, and report it is over budget for Pune. "Two payments went through on-chain; the third was refused." |
| 1:30–1:50 | Dashboard: two blue segments, the red overhang, the log | Click one tx link to stellar.expert. "Each payment is a real testnet transaction. The red piece is the payment the limit stopped." |
| 1:50–2:10 | Seller page | "The seller sees revenue per day, which agents paid, and whether they paid over x402 or MPP." |
| 2:10–2:30 | One line on the facilitator (README section or `packages/seller/src/facilitator.ts`) | "Standard x402 facilitators reject limited wallets because the limit emits its own event. Leash ships a facilitator that accepts them." |
| 2:30–2:50 | Live site: press "Run the agent", then Network tab | "Anyone can press this on the live site: nobody can spend past the daily limit. The network view counts x402 payments on Stellar through known facilitators." |
| 2:50–3:00 | Repo URL | "Clone it, `npm install && npm run demo`. Everything runs on testnet." |
