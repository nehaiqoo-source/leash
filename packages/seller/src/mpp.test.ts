import { expect, test } from "vitest";
import express from "express";
import request from "supertest";
import type { FacilitatorClient } from "@x402/core/http";
import { getNetwork, type Protocol } from "@leash/shared";
import { paid } from "./paid.ts";
import { toWebRequest } from "./mpp.ts";

const net = getNetwork("testnet");
const PAY_TO = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";

const facilitator = {
  verify: async () => { throw new Error("x402 must not be used"); },
  settle: async () => { throw new Error("x402 must not be used"); },
  getSupported: async () => ({
    kinds: [{ x402Version: 2, scheme: "exact", network: net.caip2, extra: { areFeesSponsored: true } }],
    extensions: [],
    signers: {},
  }),
} as unknown as FacilitatorClient;

function app(accept: Protocol[]) {
  let handled = 0;
  const a = express();
  a.get(
    "/weather",
    paid({ network: "testnet", price: "1", token: "XLM", payTo: PAY_TO, facilitator, accept, mpp: { secretKey: "test-secret-key-0123456789abcdef" } }),
    (_req, res) => {
      handled++;
      res.json({ forecast: "sunny" });
    },
  );
  return { a, handled: () => handled };
}

test("x402 + mpp: one 402 carries both challenges", async () => {
  const res = await request(app(["x402", "mpp"]).a).get("/weather");
  expect(res.status).toBe(402);
  expect(res.headers["payment-required"]).toBeTruthy();
  expect(res.headers["www-authenticate"]).toMatch(/^Payment /);
});

test("x402 only: no MPP challenge", async () => {
  const res = await request(app(["x402"]).a).get("/weather");
  expect(res.status).toBe(402);
  expect(res.headers["payment-required"]).toBeTruthy();
  expect(res.headers["www-authenticate"]).toBeUndefined();
});

test("an Authorization: Payment request goes to MPP, never to x402", async () => {
  const { a, handled } = app(["x402", "mpp"]);
  const res = await request(a).get("/weather").set("Authorization", "Payment not-a-real-credential");
  expect(res.status).toBe(402); // MPP rejects the bad credential with its own challenge
  expect(res.headers["www-authenticate"]).toMatch(/^Payment /);
  expect(res.headers["payment-required"]).toBeUndefined();
  expect(handled()).toBe(0);
});

test("toWebRequest keeps method, full URL and headers", () => {
  const req = { method: "GET", protocol: "http", originalUrl: "/weather?city=Pune", headers: { host: "localhost:3000", authorization: "Payment x" }, get: (h: string) => (h === "host" ? "localhost:3000" : undefined) } as never;
  const web = toWebRequest(req);
  expect(web.method).toBe("GET");
  expect(web.url).toBe("http://localhost:3000/weather?city=Pune");
  expect(web.headers.get("authorization")).toBe("Payment x");
});
