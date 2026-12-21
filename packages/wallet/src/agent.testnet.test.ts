import { expect, test } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { getNetwork } from "@leash/shared";
import { fundedKeypair } from "../../shared/src/testing/testnet.ts";
import { OwnerWallet } from "./owner.ts";
import { readBudget } from "./budget.ts";
import { Agent } from "./agent.ts";

const net = getNetwork("testnet");

test("readBudget sees the on-chain limit and the warm-up spend", async () => {
  const funder = await fundedKeypair(net);
  const agentKey = Keypair.random();
  const wallet = await OwnerWallet.create({ network: "testnet", ownerSecret: Keypair.random().secret(), funderSecret: funder.secret() });
  const { ruleId } = await wallet.addAgent({ agentPublicKey: agentKey.publicKey(), token: "XLM", dailyLimit: "2.5" });
  await wallet.fund({ token: "XLM", amount: "5" });
  await wallet.warmUp({ token: "XLM", agentSecret: agentKey.secret(), ruleId });

  const budget = await readBudget({ network: "testnet", address: wallet.address, ruleId, token: "XLM" });
  expect(budget).toMatchObject({ token: net.tokens.XLM, limit: 25_000_000n, spent: 1n, remaining: 24_999_999n, periodLedgers: 17280 });

  const agent = Agent.connect({ network: "testnet", address: wallet.address, agentSecret: agentKey.secret(), ruleId, token: "XLM" });
  expect((await agent.budget()).remaining).toBe(24_999_999n);
});
