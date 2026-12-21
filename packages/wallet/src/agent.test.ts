import { afterAll, beforeAll, describe, expect, test } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import {
  decodePaymentSignatureHeader,
  encodePaymentRequiredHeader,
  encodePaymentResponseHeader,
} from "@x402/core/http";
import type { AttemptRecord, Reporter } from "@leash/shared";
import { Agent, type AgentDeps } from "./agent.ts";
import { BudgetExceededError, ChainRejectedError, PaymentFailedError } from "./errors.ts";
import type { Budget } from "./budget.ts";

const XLM = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const WALLET = "CBER2BFOGXZYR6P2ADLUVKPGMFIEIZUJSG6E26I6CG73E3J4MA5HTWH4";
const PAY_TO = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";

const requirement = {
  scheme: "exact", network: "stellar:testnet", asset: XLM, amount: "10000000", payTo: PAY_TO,
  maxTimeoutSeconds: 60, extra: { areFeesSponsored: true },
};

// A tiny x402 seller: /free never charges, /paid charges 1 XLM, /reject charges but refuses every payment.
let server: http.Server;
let base: string;
beforeAll(async () => {
  server = http.createServer((req, res) => {
    if (req.url === "/free") return res.writeHead(200).end("free");
    const sig = req.headers["payment-signature"];
    if (!sig || req.url === "/reject") {
      const pr = { x402Version: 2, resource: { url: `${base}${req.url}` }, accepts: [requirement], error: sig ? "invalid_payment" : undefined };
      return res.writeHead(402, { "PAYMENT-REQUIRED": encodePaymentRequiredHeader(pr as never) }).end();
    }
    const payload = decodePaymentSignatureHeader(sig as string) as unknown as { payload: { tx: string } };
    const settle = { success: true, transaction: payload.payload.tx, network: "stellar:testnet", payer: WALLET };
    res.writeHead(200, { "PAYMENT-RESPONSE": encodePaymentResponseHeader(settle as never) }).end("sunny");
  });
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

function makeAgent(o: { remaining: bigint; pay?: AgentDeps["pay"] }) {
  const attempts: AttemptRecord[] = [];
  const reporter: Reporter = { payment: async () => {}, attempt: async (a) => void attempts.push(a) };
  let n = 0;
  const budget: Budget = { token: XLM, limit: 25_000_000n, spent: 25_000_000n - o.remaining, remaining: o.remaining, periodLedgers: 17280, resetsInLedgers: 0 };
  const agent = new Agent({
    network: "testnet",
    address: WALLET,
    ruleId: 1,
    token: XLM,
    reporter,
    readBudget: async () => budget,
    pay: o.pay ?? (async () => ({ x402Version: 2, payload: { tx: `tx${++n}` } })),
  });
  return { agent, attempts };
}

describe("Agent.fetch", () => {
  test("a free resource is returned untouched and nothing is reported", async () => {
    const { agent, attempts } = makeAgent({ remaining: 0n });
    const { response, payment } = await agent.fetch(`${base}/free`);
    expect(await response.text()).toBe("free");
    expect(payment).toBeUndefined();
    expect(attempts).toEqual([]);
  });

  test("pays a 402 within budget and reports the paid attempt", async () => {
    const { agent, attempts } = makeAgent({ remaining: 25_000_000n });
    const { response, payment } = await agent.fetch(`${base}/paid`);
    expect(await response.text()).toBe("sunny");
    expect(payment).toEqual({ amount: 10_000_000n, txHash: "tx1" });
    expect(attempts).toMatchObject([{ outcome: "paid", amount: "10000000", token: XLM, txHash: "tx1", agent: WALLET }]);
  });

  test("refuses before signing when the price is above the remaining budget", async () => {
    let paid = false;
    const { agent, attempts } = makeAgent({ remaining: 5_000_000n, pay: async () => ((paid = true), { x402Version: 2, payload: {} }) });
    const err = await agent.fetch(`${base}/paid`).catch((e) => e);
    expect(err).toBeInstanceOf(BudgetExceededError);
    expect(err).toMatchObject({ needed: 10_000_000n, remaining: 5_000_000n });
    expect(paid).toBe(false);
    expect(attempts).toMatchObject([{ outcome: "blocked_sdk" }]);
  });

  test("turns the chain's spending-limit rejection into ChainRejectedError", async () => {
    const { agent, attempts } = makeAgent({
      remaining: 25_000_000n,
      pay: async () => {
        throw new Error("Stellar simulation failed with error message: HostError: Error(Auth, InvalidAction)");
      },
    });
    await expect(agent.fetch(`${base}/paid`)).rejects.toBeInstanceOf(ChainRejectedError);
    expect(attempts).toMatchObject([{ outcome: "blocked_chain" }]);
  });

  test("two parallel calls with budget for one: one pays, the chain blocks the other", async () => {
    let calls = 0;
    const { agent, attempts } = makeAgent({
      remaining: 10_000_000n,
      pay: async () => {
        if (++calls === 2) throw new Error("HostError: Error(Auth, InvalidAction)");
        return { x402Version: 2, payload: { tx: "only" } };
      },
    });
    const results = await Promise.allSettled([agent.fetch(`${base}/paid`), agent.fetch(`${base}/paid`)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason).toBeInstanceOf(ChainRejectedError);
    expect(attempts.map((a) => a.outcome).sort()).toEqual(["blocked_chain", "paid"]);
  });

  test("a seller that still answers 402 after payment is a failed attempt", async () => {
    const { agent, attempts } = makeAgent({ remaining: 25_000_000n });
    await expect(agent.fetch(`${base}/reject`)).rejects.toBeInstanceOf(PaymentFailedError);
    expect(attempts).toMatchObject([{ outcome: "failed", reason: "invalid_payment" }]);
  });

  test("skipBudgetCheck lets the chain decide", async () => {
    const { agent } = makeAgent({ remaining: 0n });
    const { payment } = await agent.fetch(`${base}/paid`, undefined, { skipBudgetCheck: true });
    expect(payment?.txHash).toBe("tx1");
  });
});
