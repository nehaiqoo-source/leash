import { contract, nativeToScVal, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { getNetwork, resolveToken, type NetworkName } from "@leash/shared";

export interface Budget {
  /** SAC contract id; filled in by the caller of computeBudget. */
  token: string;
  limit: bigint;
  spent: bigint;
  remaining: bigint;
  periodLedgers: number;
  /** Ledgers until the oldest spend inside the window stops counting (0 when nothing counts). ~5 s each. */
  resetsInLedgers: number;
}

/** Mirrors the spending-limit policy's SpendingLimitData. */
export interface SpendingLimitData {
  spending_limit: bigint;
  period_ledgers: number;
  spending_history: { amount: bigint; ledger_sequence: number }[];
}

/** Spending counts while it is inside the last `period_ledgers` ledgers. */
export function computeBudget(data: SpendingLimitData, currentLedger: number): Budget {
  const windowStart = currentLedger - data.period_ledgers;
  const inWindow = data.spending_history.filter((e) => e.ledger_sequence > windowStart);
  const spent = inWindow.reduce((sum, e) => sum + BigInt(e.amount), 0n);
  const oldest = inWindow.reduce((min, e) => Math.min(min, e.ledger_sequence), Infinity);
  const limit = BigInt(data.spending_limit);
  return {
    token: "",
    limit,
    spent,
    remaining: spent >= limit ? 0n : limit - spent,
    periodLedgers: data.period_ledgers,
    resetsInLedgers: inWindow.length ? oldest + data.period_ledgers - currentLedger : 0,
  };
}

/** Reads an agent rule's budget from the spending-limit policy. Needs no secret. */
export async function readBudget(o: { network: NetworkName; address: string; ruleId: number; token: string }): Promise<Budget> {
  const net = getNetwork(o.network);
  const tx = await contract.AssembledTransaction.build({
    contractId: net.contracts.spendingLimitPolicy,
    method: "get_spending_limit_data",
    args: [xdr.ScVal.scvU32(o.ruleId), nativeToScVal(o.address, { type: "address" })],
    networkPassphrase: net.passphrase,
    rpcUrl: net.rpcUrl,
    parseResultXdr: (r) => scValToNative(r) as SpendingLimitData,
  });
  const { sequence } = await new rpc.Server(net.rpcUrl).getLatestLedger();
  return { ...computeBudget(tx.result as SpendingLimitData, sequence), token: resolveToken(net, o.token).contractId };
}
