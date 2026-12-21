// MPP "charge" path of paid(): one-time SEP-41 transfers under HTTP Payment Authentication.
// Only G-account payers can use it (@stellar/mpp rejects contract payers), so Leash agents use x402.
import type { NextFunction, Request as ExpressRequest, Response as ExpressResponse } from "express";
import { Mppx, Store, stellar } from "@stellar/mpp/charge/server";
import { Receipt } from "mppx";
import type { NetworkConfig, NetworkName, Reporter } from "@leash/shared";

export interface MppOptions {
  /** Secret mppx uses to sign and check its challenges. */
  secretKey: string;
  /** When set, the server pays the network fee (client signs only the auth entry). */
  feePayerSecret?: string;
}

/** An Express request as a Fetch API Request (what mppx handlers take). */
export function toWebRequest(req: ExpressRequest): Request {
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (v === undefined) continue;
    headers.set(k, Array.isArray(v) ? v.join(", ") : String(v));
  }
  const url = `${req.protocol}://${req.get("host")}${req.originalUrl}`;
  return new Request(url, { method: req.method, headers });
}

export function isMppRequest(req: ExpressRequest): boolean {
  return /^Payment\s/i.test(req.headers.authorization ?? "");
}

async function sendWebResponse(res: ExpressResponse, web: Response): Promise<void> {
  res.status(web.status);
  web.headers.forEach((v, k) => res.setHeader(k, v));
  res.send(Buffer.from(await web.arrayBuffer()));
}

export interface MppCharge {
  /** The MPP challenge headers for a request without credentials (merged into the x402 402). */
  challengeHeaders(req: ExpressRequest): Promise<Headers>;
  /** Handle a request carrying `Authorization: Payment …`: settle, report, then next(). */
  handle(req: ExpressRequest, res: ExpressResponse, next: NextFunction): Promise<void>;
}

export function createMppCharge(o: {
  network: NetworkName;
  net: NetworkConfig;
  payTo: string;
  asset: string;
  price: string;
  amount: string;
  description?: string;
  mpp: MppOptions;
  reporter: Reporter;
}): MppCharge {
  const mppx = Mppx.create({
    secretKey: o.mpp.secretKey,
    methods: [
      stellar.charge({
        recipient: o.payTo,
        currency: o.asset,
        network: o.net.caip2,
        rpcUrl: o.net.rpcUrl,
        store: Store.memory(),
        // Secret as a string: @stellar/mpp runs on its own SDK 15, whose Keypair class differs from ours.
        ...(o.mpp.feePayerSecret ? { feePayer: { envelopeSigner: o.mpp.feePayerSecret } } : {}),
      }),
    ],
  });
  const charge = () => mppx.charge({ amount: o.price, description: o.description ?? "" });

  return {
    async challengeHeaders(req) {
      const result = await charge()(toWebRequest(req));
      return result.status === 402 ? result.challenge.headers : new Headers();
    },
    async handle(req, res, next) {
      const result = await charge()(toWebRequest(req));
      if (result.status === 402) return sendWebResponse(res, result.challenge);
      const receiptHeader = result.withReceipt(new Response(null)).headers.get("Payment-Receipt");
      if (receiptHeader) res.setHeader("Payment-Receipt", receiptHeader);
      const receipt = receiptHeader ? Receipt.deserialize(receiptHeader) : undefined;
      await o.reporter.payment({
        txHash: receipt?.reference ?? "",
        network: o.network,
        protocol: "mpp",
        payer: "",
        payTo: o.payTo,
        token: o.asset,
        amount: o.amount,
        route: req.path,
        createdAt: new Date().toISOString(),
      });
      next();
    },
  };
}
