import type { RequestHandler } from "express";
import { createMppCharge, isMppRequest, type MppOptions } from "./mpp.ts";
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

  const x402 = paymentMiddleware(
    {
      accepts: [{ scheme: "exact", network: net.caip2, payTo: o.payTo, price: { amount, asset } }],
      description: o.description,
    },
    server,
  ) as RequestHandler;

  const accept = o.accept ?? (o.mpp ? ["x402", "mpp"] : ["x402"]);
  if (accept.includes("mpp") && !o.mpp) throw new Error("paid(): accept includes \"mpp\" but no mpp options were given");
  const mpp = accept.includes("mpp") && o.mpp
    ? createMppCharge({ network: o.network, net, payTo: o.payTo, asset, price: o.price, amount, description: o.description, mpp: o.mpp, reporter })
    : undefined;
  const offerX402 = accept.includes("x402");

  return async (req, res, next) => {
    try {
      if (mpp && isMppRequest(req)) return await mpp.handle(req, res, next);
      if (!offerX402) {
        if (!mpp) return next(new Error("paid(): no protocol to accept"));
        return await mpp.handle(req, res, next); // answers with the MPP 402 challenge
      }
      if (mpp && !req.headers["payment-signature"]) {
        (await mpp.challengeHeaders(req)).forEach((v, k) => {
          if (k.toLowerCase() === "www-authenticate") res.setHeader(k, v);
        });
      }
      return await x402(req, res, next);
    } catch (err) {
      next(err);
    }
  };
}

export type { MppOptions };
