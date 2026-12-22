import { StrKey } from "@stellar/stellar-sdk";
import { Client as SmartAccountClient } from "smart-account-kit-bindings";
import { getNetwork, type NetworkName } from "@leash/shared";
import { readBudget } from "./budget.ts";

/** An agent's rule as the wallet contract has it. */
export interface AgentRule {
  /** The one token contract the rule may call. */
  token: string;
  /** The agent's public key (G...). */
  signer: string;
  hasSpendingLimit: boolean;
  limit: bigint;
}

/** Reads an agent rule from the chain. Needs no secret. Throws when it is not a one-agent, one-token rule. */
export async function readAgentRule(o: { network: NetworkName; address: string; ruleId: number }): Promise<AgentRule> {
  const net = getNetwork(o.network);
  const client = new SmartAccountClient({ contractId: o.address, networkPassphrase: net.passphrase, rpcUrl: net.rpcUrl });
  const rule = (await client.get_context_rule({ context_rule_id: o.ruleId })).result;
  if (rule.context_type.tag !== "CallContract") throw new Error("not an agent rule: it is not limited to one contract");
  const [signer] = rule.signers;
  if (rule.signers.length !== 1 || signer.tag !== "External" || signer.values[0] !== net.contracts.ed25519Verifier) {
    throw new Error("not an agent rule: expected exactly one ed25519 agent key");
  }
  const token = rule.context_type.values[0];
  const hasSpendingLimit = rule.policies.includes(net.contracts.spendingLimitPolicy);
  const limit = hasSpendingLimit ? (await readBudget({ ...o, token })).limit : 0n;
  return { token, signer: StrKey.encodeEd25519PublicKey(signer.values[1] as never), hasSpendingLimit, limit };
}
