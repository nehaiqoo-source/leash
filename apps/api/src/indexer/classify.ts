import type { Protocol } from "@leash/shared";

export interface FacilitatorInfo {
  name: string;
  protocol: Protocol;
}

/**
 * The detection rule: a transaction paid for (fee source) or sent by a known facilitator or MPP sponsor account is
 * an x402 / MPP payment. Heuristic by design: accounts not in the list are not counted.
 */
export function classify(
  tx: { source: string; feeSource?: string },
  facilitators: Map<string, FacilitatorInfo>,
): { protocol: Protocol; facilitator: string } | null {
  const account = tx.feeSource ?? tx.source;
  const f = facilitators.get(account);
  return f ? { protocol: f.protocol, facilitator: account } : null;
}
