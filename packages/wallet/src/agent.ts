import { Keypair } from "@stellar/stellar-sdk";
import {
  decodePaymentRequiredHeader,
  decodePaymentResponseHeader,
  encodePaymentSignatureHeader,
} from "@x402/core/http";
import { ExactStellarScheme } from "@x402/stellar/exact/client";
import {
  accountAuthorizer,
  getNetwork,
  noopReporter,
  resolveToken,
  type AttemptOutcome,
  type NetworkName,
  type Reporter,
} from "@leash/shared";
import { readBudget, type Budget } from "./budget.ts";
import { BudgetExceededError, ChainRejectedError, PaymentFailedError, isChainRejection } from "./errors.ts";

type Requirement = {
  scheme: string;
  network: string;
  asset: string;
  amount: string;
  payTo: string;
  maxTimeoutSeconds: number;
  extra: Record<string, unknown>;
};
type PaymentRequired = { x402Version: number; resource: unknown; accepts: Requirement[]; error?: string };
/** What the x402 scheme client returns: everything but `accepted`/`resource`. */
type PartialPayload = { x402Version: number; payload: Record<string, unknown> };

export interface AgentDeps {
  network: NetworkName;
  address: string;
  ruleId: number;
  /** SAC contract id the agent's rule may spend. */
  token: string;
  reporter: Reporter;
  readBudget: () => Promise<Budget>;
  pay: (req: Requirement) => Promise<PartialPayload>;
}

export interface PaidResult {
  response: Response;
  payment?: { amount: bigint; txHash: string };
}

/** The AI side of a Leash wallet: holds only the agent key, pays x402 within its on-chain budget. */
export class Agent {
  constructor(private readonly d: AgentDeps) {}

  static connect(o: {
    network: NetworkName;
    address: string;
    agentSecret: string;
    ruleId: number;
    token: string;
    reporter?: Reporter;
  }): Agent {
    const net = getNetwork(o.network);
    const token = resolveToken(net, o.token).contractId;
    const scheme = new ExactStellarScheme(
      {
        address: o.address,
        signAuthEntry: async () => {
          throw new Error("a smart account signs through authorizeEntry");
        },
        authorizeEntry: accountAuthorizer(o.address, Keypair.fromSecret(o.agentSecret), [o.ruleId], net) as never,
      },
      { url: net.rpcUrl },
    );
    return new Agent({
      network: o.network,
      address: o.address,
      ruleId: o.ruleId,
      token,
      reporter: o.reporter ?? noopReporter,
      readBudget: () => readBudget({ network: o.network, address: o.address, ruleId: o.ruleId, token }),
      pay: (req) => scheme.createPaymentPayload(2, req as never) as Promise<PartialPayload>,
    });
  }

  get address(): string {
    return this.d.address;
  }

  get ruleId(): number {
    return this.d.ruleId;
  }

  budget(): Promise<Budget> {
    return this.d.readBudget();
  }

  async fetch(url: string, init?: RequestInit, opts: { skipBudgetCheck?: boolean } = {}): Promise<PaidResult> {
    const first = await fetch(url, init);
    if (first.status !== 402) return { response: first };

    const header = first.headers.get("PAYMENT-REQUIRED");
    if (!header) return { response: first }; // not x402 (e.g. MPP only): hand it back
    const required = decodePaymentRequiredHeader(header) as unknown as PaymentRequired;
    const net = getNetwork(this.d.network);
    const req = required.accepts.find(
      (a) => a.scheme === "exact" && a.network === net.caip2 && a.asset === this.d.token,
    );
    if (!req) {
      throw new PaymentFailedError(`no x402 option in this wallet's token (${this.d.token}) on ${net.caip2}`);
    }
    const amount = BigInt(req.amount);
    const report = (outcome: AttemptOutcome, extra: { txHash?: string; reason?: string } = {}) =>
      this.d.reporter.attempt({
        agent: this.d.address,
        network: this.d.network,
        url,
        amount: req.amount,
        token: req.asset,
        outcome,
        ...extra,
        createdAt: new Date().toISOString(),
      });

    if (!opts.skipBudgetCheck) {
      const { remaining } = await this.d.readBudget();
      if (amount > remaining) {
        const err = new BudgetExceededError(amount, remaining);
        await report("blocked_sdk", { reason: err.message });
        throw err;
      }
    }

    let partial: PartialPayload;
    try {
      partial = await this.d.pay(req);
    } catch (err) {
      if (isChainRejection(err)) {
        const rejected = new ChainRejectedError(String((err as Error).message));
        await report("blocked_chain", { reason: rejected.message });
        throw rejected;
      }
      await report("failed", { reason: String((err as Error).message).slice(0, 300) });
      throw err;
    }

    const payload = { ...partial, accepted: req, resource: required.resource };
    const headers = new Headers(init?.headers);
    headers.set("PAYMENT-SIGNATURE", encodePaymentSignatureHeader(payload as never));
    const paid = await fetch(url, { ...init, headers });

    if (paid.status === 402) {
      const again = paid.headers.get("PAYMENT-REQUIRED");
      const reason = (again && (decodePaymentRequiredHeader(again) as unknown as PaymentRequired).error) || "payment rejected";
      await report(isChainRejection(reason) ? "blocked_chain" : "failed", { reason });
      throw isChainRejection(reason) ? new ChainRejectedError(reason) : new PaymentFailedError(reason);
    }
    const settledHeader = paid.headers.get("PAYMENT-RESPONSE");
    const txHash = settledHeader ? (decodePaymentResponseHeader(settledHeader) as { transaction: string }).transaction : "";
    await report("paid", { txHash });
    return { response: paid, payment: { amount, txHash } };
  }
}
