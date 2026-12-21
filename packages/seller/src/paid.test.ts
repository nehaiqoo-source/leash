import { describe, expect, test } from "vitest";
import express from "express";
import request from "supertest";
import { decodePaymentRequiredHeader, encodePaymentSignatureHeader } from "@x402/core/http";
import type { FacilitatorClient } from "@x402/core/http";
import { getNetwork, type PaymentRecord, type Reporter } from "@leash/shared";
import { paid } from "./paid.ts";
import { wellKnown } from "./well-known.ts";

const net = getNetwork("testnet");
const PAY_TO = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const PAYER = "CBER2BFOGXZYR6P2ADLUVKPGMFIEIZUJSG6E26I6CG73E3J4MA5HTWH4";
const TX = "ab".repeat(32);

function stubFacilitator(settleOk: boolean): FacilitatorClient {
  return {
    verify: async () => ({ isValid: true, payer: PAYER }),
    settle: async () =>
      settleOk
        ? { success: true, transaction: TX, network: net.caip2, payer: PAYER }
        : { success: false, transaction: "", network: net.caip2, errorReason: "invalid_exact_stellar_payload_simulation_failed" },
    getSupported: async () => ({
      kinds: [{ x402Version: 2, scheme: "exact", network: net.caip2, extra: { areFeesSponsored: true } }],
      extensions: [],
      signers: {},
    }),
  } as unknown as FacilitatorClient;
}

function app(settleOk = true) {
  const payments: PaymentRecord[] = [];
  const reporter: Reporter = { payment: async (p) => void payments.push(p), attempt: async () => {} };
  const a = express();
  a.get(
    "/weather",
    paid({ network: "testnet", price: "1", token: "XLM", payTo: PAY_TO, facilitator: stubFacilitator(settleOk), reporter, description: "Weather" }),
    (_req, res) => res.json({ forecast: "sunny" }),
  );
  return { a, payments };
}

async function paymentHeaderFor(a: express.Express) {
  const first = await request(a).get("/weather");
  const required = decodePaymentRequiredHeader(first.headers["payment-required"]) as any;
  return encodePaymentSignatureHeader({
    x402Version: 2,
    resource: required.resource,
    accepted: required.accepts[0],
    payload: { transaction: "AAAA" },
  } as never);
}

describe("paid() x402", () => {
  test("no payment → 402 with one exact Stellar option priced in base units", async () => {
    const res = await request(app().a).get("/weather");
    expect(res.status).toBe(402);
    const required = decodePaymentRequiredHeader(res.headers["payment-required"]) as any;
    expect(required.accepts).toHaveLength(1);
    expect(required.accepts[0]).toMatchObject({
      scheme: "exact",
      network: "stellar:testnet",
      amount: "10000000",
      asset: net.tokens.XLM,
      payTo: PAY_TO,
      extra: { areFeesSponsored: true },
    });
  });

  test("a valid payment runs the handler, returns PAYMENT-RESPONSE and reports one x402 payment", async () => {
    const { a, payments } = app();
    const res = await request(a).get("/weather").set("PAYMENT-SIGNATURE", await paymentHeaderFor(a));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ forecast: "sunny" });
    expect(res.headers["payment-response"]).toBeTruthy();
    expect(payments).toHaveLength(1);
    expect(payments[0]).toMatchObject({
      txHash: TX, network: "testnet", protocol: "x402", payer: PAYER, payTo: PAY_TO,
      token: net.tokens.XLM, amount: "10000000", route: "/weather",
    });
  });

  test("a payment that fails to settle (e.g. a replay) gets 402 and is not reported", async () => {
    const { a, payments } = app(false);
    const res = await request(a).get("/weather").set("PAYMENT-SIGNATURE", await paymentHeaderFor(a));
    expect(res.status).toBe(402);
    expect(payments).toEqual([]);
  });
});

test("wellKnown lists the paid routes", async () => {
  const a = express();
  a.get("/.well-known/leash.json", wellKnown([{ path: "/weather", method: "GET", price: "1", token: "XLM", description: "Weather" }]));
  const res = await request(a).get("/.well-known/leash.json");
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ leash: 1, routes: [{ path: "/weather", method: "GET", price: "1", token: "XLM", description: "Weather" }] });
});
