// What someone who stole the agent's key could try. Each attack is a real contract call signed with that key and run by
// the network against the wallet contract, in enforcing mode. It is never submitted, so a hole would not cost anything.
import { contract, Keypair, nativeToScVal, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { Client as SmartAccountClient } from "smart-account-kit-bindings";
import { accountAuthorizer, getNetwork, resolveToken, toBaseUnits, type NetworkName } from "@leash/shared";
import { isChainRejection } from "./errors.ts";

export const ATTACKS = ["overspend", "allowance", "other-token", "raise-limit", "add-key", "act-as-owner"] as const;
export type AttackId = (typeof ATTACKS)[number];

export interface AttackTarget {
  network: NetworkName;
  address: string;
  agentSecret: string;
  /** The rule the attacker signs under. */
  ruleId: number;
  /** The agent's own rule, when the attacker signs under another one. */
  agentRuleId?: number;
  token: string;
  /** The agent's daily limit. */
  limit: string;
  /** A funded G account to build the call from. It signs nothing; it is also where the stolen money would go. */
  payer: string;
}

export interface AttackResult {
  refused: boolean;
  /** The contract's error, e.g. 3221 SpendingLimitExceeded. */
  code?: number;
  reason?: string;
}

const REASONS: Record<number, string> = {
  3002: "UnvalidatedContext",
  3221: "SpendingLimitExceeded",
  3223: "NotAllowed",
};
const OWNER_RULE = 0;
const DAY = 17280;

const addr = (a: string) => nativeToScVal(a, { type: "address" });
const i128 = (n: bigint) => nativeToScVal(n, { type: "i128" });

/** Throws when the network could not give an answer (it was down, the wallet is empty). That is not a refusal. */
export async function tryAttack(id: AttackId, t: AttackTarget): Promise<AttackResult> {
  const net = getNetwork(t.network);
  const { sequence } = await new rpc.Server(net.rpcUrl).getLatestLedger();
  const base = { networkPassphrase: net.passphrase, rpcUrl: net.rpcUrl, publicKey: t.payer };
  const call = (contractId: string, method: string, args: xdr.ScVal[]) =>
    contract.AssembledTransaction.build<xdr.ScVal>({ ...base, contractId, method, args, parseResultXdr: (r) => r });
  const token = resolveToken(net, t.token).contractId;
  const other = token === net.tokens.USDC ? net.tokens.XLM : net.tokens.USDC;
  const tooMuch = toBaseUnits(t.limit) + toBaseUnits("1");
  const pay = () => call(token, "transfer", [addr(t.address), addr(t.payer), i128(tooMuch)]);
  const allow = (what: string) => call(what, "approve", [addr(t.address), addr(t.payer), i128(tooMuch), xdr.ScVal.scvU32(sequence + DAY)]);
  const agent = Keypair.fromSecret(t.agentSecret);

  const build: Record<AttackId, () => Promise<contract.AssembledTransaction<unknown>>> = {
    overspend: pay,
    "act-as-owner": pay,
    allowance: () => allow(token),
    "other-token": () => allow(other),
    "raise-limit": async () => {
      const rule = await call(t.address, "get_context_rule", [xdr.ScVal.scvU32(t.agentRuleId ?? t.ruleId)]);
      return call(net.contracts.spendingLimitPolicy, "set_spending_limit", [i128(tooMuch * 1000n), rule.result, addr(t.address)]);
    },
    "add-key": () =>
      new SmartAccountClient({ ...base, contractId: t.address }).add_context_rule({
        context_type: { tag: "Default", values: undefined as never },
        name: "attacker",
        valid_until: null,
        signers: [{ tag: "External", values: [net.contracts.ed25519Verifier, agent.rawPublicKey()] }],
        policies: new Map(),
      }),
  };

  const tx = await build[id]();
  const ruleId = id === "act-as-owner" ? OWNER_RULE : t.ruleId;
  await tx.signAuthEntries({ address: t.address, authorizeEntry: accountAuthorizer(t.address, agent, [ruleId], net) as never, expiration: sequence + 60 });
  await tx.simulate();
  const sim = tx.simulation;
  if (!sim) throw new Error("Stellar testnet gave no answer. Try again in a moment.");
  if (!rpc.Api.isSimulationError(sim)) return { refused: false };
  if (!isChainRejection(sim.error)) throw new Error(sim.error);
  const code = contractError(sim.events);
  return { refused: true, ...(code !== undefined && { code, reason: REASONS[code] }) };
}

/** The first contract error in the network's trace: what the wallet or its policy said before the call was dropped. */
function contractError(events: xdr.DiagnosticEvent[]): number | undefined {
  for (const { event } of events) {
    const topics = event.body.v0.topics;
    if (topics[0]?.type !== "scvSymbol" || scValToNative(topics[0]) !== "error" || !topics[1]) continue;
    const err = scValToNative(topics[1]) as { type?: string; code?: number };
    if (err.type === "contract") return err.code;
  }
  return undefined;
}
