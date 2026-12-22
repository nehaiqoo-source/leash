import { expect, test } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { getNetwork } from "@leash/shared";
import { fundedKeypair } from "../../shared/src/testing/testnet.ts";
import { ATTACKS, tryAttack, type AttackTarget } from "./attacks.ts";
import { OwnerWallet } from "./owner.ts";
import { tokenBalance } from "./token.ts";

const net = getNetwork("testnet");

test("the wallet contract refuses every attack made with the agent's key, for the expected reason", async () => {
  const funder = await fundedKeypair(net);
  const [owner, agent] = [Keypair.random(), Keypair.random()];
  const wallet = await OwnerWallet.create({ network: "testnet", ownerSecret: owner.secret(), funderSecret: funder.secret() });
  const { ruleId } = await wallet.addAgent({ agentPublicKey: agent.publicKey(), token: "XLM", dailyLimit: "2.5" });
  await wallet.fund({ token: "XLM", amount: "10" });
  await wallet.warmUp({ token: "XLM", agentSecret: agent.secret(), ruleId });
  const target: AttackTarget = { network: "testnet", address: wallet.address, agentSecret: agent.secret(), ruleId, token: "XLM", limit: "2.5", payer: funder.publicKey() };

  const results = Object.fromEntries(await Promise.all(ATTACKS.map(async (id) => [id, await tryAttack(id, target)] as const)));
  expect(results).toEqual({
    overspend: { refused: true, code: 3221, reason: "SpendingLimitExceeded" },
    allowance: { refused: true, code: 3223, reason: "NotAllowed" },
    "other-token": { refused: true, code: 3002, reason: "UnvalidatedContext" },
    "raise-limit": { refused: true, code: 3002, reason: "UnvalidatedContext" },
    "add-key": { refused: true, code: 3002, reason: "UnvalidatedContext" },
    "act-as-owner": { refused: true, code: 3002, reason: "UnvalidatedContext" },
  });

  // The same calls go through for a key that is allowed to make them, so it is the rule that stops the agent.
  const asOwner: AttackTarget = { ...target, agentSecret: owner.secret(), ruleId: 0, agentRuleId: ruleId };
  const owned = await Promise.all(ATTACKS.map((id) => tryAttack(id, asOwner)));
  expect(owned.map((r) => r.refused)).toEqual(ATTACKS.map(() => false));

  // Attacks are only simulated: nothing moved, whatever the answer was.
  expect(await tokenBalance(net, net.tokens.XLM, wallet.address)).toBe(100_000_000n - 1n);
});
