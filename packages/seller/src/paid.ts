import type { RequestHandler } from "express";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import type { FacilitatorClient } from "@x402/core/http";
import { ExactStellarScheme } from "@x402/stellar/exact/server";
import {
  getNetwork,
  noopReporter,
  resolveToken,
  toBaseUnits,
  type NetworkName,
  type Protocol,
  type Reporter,
} from "@leash/shared";

/** MPP settings; filled in by the MPP path (Task 7). */
export interface MppOptions {
  /** Secret used by mppx to sign and check its challenges. */
  secretKey: string;
}

export interface PaidOptions {
  network: NetworkName;
  /** Human price, e.g. "1" or "0.01". */
  price: string;
  /** "XLM", "USDC" or a SAC contract id. */
  token: string;
  /** G or C address that receives the payment. */
  payTo: string;
  /** Protocols to offer. Default: x402, plus MPP when `mpp` is set. */
  accept?: Protocol[];
  description?: string;
  facilitator: FacilitatorClient;
  mpp?: MppOptions;
  reporter?: Reporter;
}

/** Express handler that charges for the route it guards, then calls next(). */
export function paid(o: PaidOptions): RequestHandler {
  const net = getNetwork(o.network);
  const { contractId: asset } = resolveToken(net, o.token);
  const amount = toBaseUnits(o.price).toString();
  const reporter = o.reporter ?? noopReporter;

  const server = new x402ResourceServer(o.facilitator).register(net.caip2, new ExactStellarScheme());
  server.onAfterSettle(async (ctx) => {
    const route = (ctx.transportContext as { request?: { path?: string } } | undefined)?.request?.path ?? "";
    await reporter.payment({
      txHash: ctx.result.transaction,
      network: o.network,
      protocol: "x402",
      payer: ctx.result.payer ?? "",
      payTo: o.payTo,
      token: asset,
      amount,
      route,
      createdAt: new Date().toISOString(),
    });
  });

  return paymentMiddleware(
    {
      accepts: [{ scheme: "exact", network: net.caip2, payTo: o.payTo, price: { amount, asset } }],
      description: o.description,
    },
    server,
  ) as RequestHandler;
}
