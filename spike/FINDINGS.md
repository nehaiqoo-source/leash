# Spike findings: agent smart-account wallet + x402 / MPP (Stellar testnet, 2026-12-21)

Throwaway spike. Script: `x402-smart-account.mjs`. Everything ran on testnet with real transactions.

## Verdict: GO, with one design change

An OpenZeppelin smart account (stellar-accounts v0.8.0) can pay over x402, and the on-chain
spending limit does stop an agent from overspending. But standard x402 facilitators reject
payments from a wallet that has a spending limit, so **our seller kit must ship its own facilitator**.

## What was tested

| Test | Result |
|---|---|
| Smart account (C... address) pays over x402, no policy | ✅ settled 3/3 |
| Owner key on Default rule, agent key on `CallContract(token)` rule | ✅ works |
| Agent rule + spending limit 2.5 XLM/day, standard facilitator checks | ❌ rejected: `event_not_transfer` |
| Same, facilitator that ignores the policy contract's events | ✅ 1 XLM, 1 XLM settled; 3rd 1 XLM **blocked** at simulation |
| MPP charge from a smart account | ❌ not supported (read from SDK source, not run) |

Sample transactions (testnet):
- No-limit agent payment: https://stellar.expert/explorer/testnet/tx/9c84bd4e6537e814a708b154a39b02467642fae8d81ff8306d0db07c5b3ffe4d
- Limited agent payment #2: https://stellar.expert/explorer/testnet/tx/59eeb48561c5e714c922ad44a0e581803650ccc28fbe47d67f5b9b99c92d3b19

## Findings that change the design

1. **x402 supports contract payers.** `@x402/stellar` client has an `authorizeEntry` override "for contract (C) accounts".
   The facilitator does not require a G account; it simulates the tx, so `__check_auth` runs.
2. **The spending-limit policy emits its own event.** `@x402/stellar` facilitator rejects any contract event
   that is not the token `transfer` (`validateSimulationEvents`). So Coinbase / OZ / community facilitators
   built on this code will reject limited agent wallets. (Hosted facilitators not tested: they need API keys.)
   → Our facilitator allows events from an allowlist of known policy contracts, nothing else.
3. **Fees.** Default facilitator ceiling is 50,000 stroops (0.005 XLM).
   - First payment from a new wallet: ~0.15–0.32 XLM (one-time storage). Exceeds the default ceiling.
   - Later payments, no policy: ~0.0011 XLM. Fits.
   - Later payments with spending limit: ~0.029 XLM. Exceeds the default ceiling.
   → Our facilitator needs a higher ceiling for smart accounts; wallet setup should include a warm-up tx.
4. **MPP charge rejects contract payers** in every mode (`@stellar/mpp` `verify-auth.js`: "contract authorizers
   cannot be verified off-chain"; push mode checks a G-key signature). So the agent wallet pays over **x402**.
   The seller kit can still accept MPP from ordinary G wallets. MPP sessions (channels) were not tested.
5. **Spending limit works only on a `CallContract(token)` rule** (`OnlyCallContractAllowed` on Default).
   That gives the right shape anyway: owner key = full control, agent key = one token, capped per day.
6. **Smart Account Kit's `connectWallet` is passkey-only.** For a server-side agent we sign auth entries ourselves
   (~30 lines in the script: preimage-v1 digest + AuthPayload map). The kit remains useful for the owner's browser UI.
7. Over-limit error surfaces as `HostError: Error(Auth, InvalidAction)`, not the friendly `#3221`.
   Our agent SDK should check remaining budget (`get_spending_limit_data`) before paying, for a clear message.

## Not verified
- Hosted facilitators (OZ Channels, Coinbase) with smart-account payers.
- USDC instead of XLM (same SEP-41 path; needs testnet USDC in the wallet).
- MPP session/channel funded from a smart account.
