# Demo video plan (under 3 minutes)

Everything is recorded on the live site: https://leash-flame.vercel.app/wallet. No terminal except for Claude.

Before recording:

- Buy one weather report on any wallet a minute earlier. The first payment after a quiet spell is slow (about 30 s).
- Start with no wallet in the browser: a private window, or "Delete from this browser" on an old test wallet.
- Have a terminal with Claude Code open.
- "Connect Claude" shows the agent's key on screen. It is a testnet key, but switch that agent off after recording.

| Time | Show | Say |
|---|---|---|
| 0:00-0:20 | Your face or a title card, then the wallet page | "Rahul gives his AI agent a wallet so it can pay for APIs. At night the agent gets stuck in a loop, or someone steals its key. By morning the wallet is empty. Leash is a wallet where that cannot happen." |
| 0:20-0:45 | Type 2.5, press **Create wallet** (cut the wait) | "I choose what the agent may spend in a day. My browser puts a smart wallet on Stellar testnet. The limit is in the contract, not on our server." |
| 0:45-1:10 | **Buy a weather report** twice, then a third time | "Each report costs 1 XLM, paid over x402. The third one is refused: the day's budget is used up." Open one transaction link. |
| 1:10-1:45 | **Run 6 attacks**, let the answers come in | "Now suppose the key is stolen, and the thief skips all our checks. Overspend, let a thief withdraw later, raise the limit, become an owner. The contract refuses all six." |
| 1:45-2:20 | **Set limit** to 2.5 again for a fresh budget, **Connect Claude**, paste the two commands, ask Claude: "Get the weather for Delhi, Mumbai and Pune." | "Claude gets the same wallet. It pays for two cities and tells me the budget is over for the third." |
| 2:20-2:35 | **Switch the agent off** | "One click, and every copy of that key stops working." |
| 2:35-2:50 | README, "The problem" | "Standard x402 facilitators reject wallets with a limit. We built one that accepts them, and a seller kit for x402 and MPP." |
| 2:50-3:00 | Repo and site URLs | "Try it in your browser. Nothing to install." |
