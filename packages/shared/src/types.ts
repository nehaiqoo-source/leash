import type { NetworkName } from "./networks.ts";

export type Protocol = "x402" | "mpp";

/** A settled payment. Amounts are base-unit strings (7 decimals). */
export interface PaymentRecord {
  txHash: string;
  network: NetworkName;
  protocol: Protocol;
  payer: string;
  payTo: string;
  /** SAC contract id */
  token: string;
  amount: string;
  route: string;
  facilitator?: string;
  createdAt: string;
}

export type AttemptOutcome = "paid" | "blocked_sdk" | "blocked_chain" | "failed";

/** One payment attempt by an agent, whatever its outcome. */
export interface AttemptRecord {
  agent: string;
  network: NetworkName;
  url: string;
  amount: string;
  token: string;
  outcome: AttemptOutcome;
  txHash?: string;
  reason?: string;
  createdAt: string;
}
