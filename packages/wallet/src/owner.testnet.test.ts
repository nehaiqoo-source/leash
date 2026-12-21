import { expect, test } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { getNetwork } from "@leash/shared";
import { fundedKeypair } from "../../shared/src/testing/testnet.ts";
import { OwnerWallet } from "./owner.ts";
import { tokenBalance } from "./token.ts";

const net = getNetwork("testnet");

test("owner creates a wallet, adds a limited agent, funds and warms it up", async () => {
  const funder = await fundedKeypair(net);
  const owner = Keypair.random();
  const agent = Keypair.random();

  const wallet = await OwnerWallet.create({ network: "testnet", ownerSecret: owner.secret(), funderSecret: funder.secret() });
  expect(wallet.address).toMatch(/^C[A-Z2-7]{55}$/);

  const { ruleId, txHash } = await wallet.addAgent({ agentPublicKey: agent.publicKey(), token: "XLM", dailyLimit: "2.5" });
  expect(ruleId).toBe(1);
  expect(txHash).toMatch(/^[0-9a-f]{64}$/);

  await wallet.fund({ token: "XLM", amount: "10" });
  expect(await tokenBalance(net, net.tokens.XLM, wallet.address)).toBe(100_000_000n);

  const warm = await wallet.warmUp({ token: "XLM", agentSecret: agent.secret(), ruleId });
  expect(warm).toMatch(/^[0-9a-f]{64}$/);
  expect(await tokenBalance(net, net.tokens.XLM, wallet.address)).toBe(100_000_000n - 1n);

  // load() reattaches to the same wallet without redeploying
  const again = OwnerWallet.load({ network: "testnet", address: wallet.address, ownerSecret: owner.secret(), funderSecret: funder.secret() });
  expect(again.address).toBe(wallet.address);
});
