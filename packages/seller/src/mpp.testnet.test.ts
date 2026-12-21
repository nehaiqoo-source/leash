import { afterAll, expect, test } from "vitest";
import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Keypair, rpc } from "@stellar/stellar-sdk";
import { Mppx, stellar } from "@stellar/mpp/charge/client";
import { getNetwork, type PaymentRecord } from "@leash/shared";
import { fundedKeypair } from "../../shared/src/testing/testnet.ts";
import { createLeashFacilitator } from "./facilitator.ts";
import { paid } from "./paid.ts";

const net = getNetwork("testnet");
let server: Server | undefined;
afterAll(() => server?.close());

test("a G-account MPP client pays /weather and the seller reports one MPP payment", async () => {
  const [seller, payer, facilitatorKey] = await Promise.all([fundedKeypair(net), fundedKeypair(net), fundedKeypair(net)]);
  const payments: PaymentRecord[] = [];
  const app = express();
  app.get(
    "/weather",
    paid({
      network: "testnet", price: "1", token: "XLM", payTo: seller.publicKey(),
      facilitator: createLeashFacilitator({ network: "testnet", signerSecret: facilitatorKey.secret() }),
      mpp: { secretKey: Keypair.random().secret() },
      reporter: { payment: async (p) => void payments.push(p), attempt: async () => {} },
    }),
    (_req, res) => res.json({ forecast: "sunny" }),
  );
  server = app.listen(0);
  await new Promise((r) => server!.once("listening", r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/weather`;

  // mppx 0.6.x parses any PAYMENT-REQUIRED header as EVM-only x402 and throws on a Stellar one,
  // so an MPP buyer facing a dual 402 drops the x402 header before mppx sees it.
  const mppOnlyFetch: typeof fetch = async (input, init) => {
    const res = await fetch(input, init);
    if (res.status !== 402 || !res.headers.has("payment-required")) return res;
    const headers = new Headers(res.headers);
    headers.delete("payment-required");
    return new Response(await res.arrayBuffer(), { status: res.status, headers });
  };
  const client = Mppx.create({ methods: [stellar.charge({ secretKey: payer.secret() })], polyfill: false, fetch: mppOnlyFetch });
  const res = await client.fetch(url);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ forecast: "sunny" });
  expect(payments).toHaveLength(1);
  expect(payments[0]).toMatchObject({ protocol: "mpp", amount: "10000000", token: net.tokens.XLM, route: "/weather" });
  expect((await new rpc.Server(net.rpcUrl).getTransaction(payments[0].txHash)).status).toBe("SUCCESS");
});
