import { afterAll, beforeAll, expect, test, vi } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { httpReporter } from "./reporter.ts";
import type { AttemptRecord, PaymentRecord } from "./types.ts";

const received: { url?: string; auth?: string; body: unknown }[] = [];
let server: http.Server;
let base: string;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => {
      received.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(data) });
      res.writeHead(req.url === "/fail/payments" ? 500 : 201).end();
    });
  });
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

const payment: PaymentRecord = {
  txHash: "ab".repeat(32), network: "testnet", protocol: "x402", payer: "CABC", payTo: "GXYZ",
  token: "CDLZ", amount: "10000000", route: "/weather", createdAt: "2026-12-21T00:00:00.000Z",
};
const attempt: AttemptRecord = {
  agent: "CABC", network: "testnet", url: "http://x/weather", amount: "10000000", token: "CDLZ",
  outcome: "blocked_sdk", reason: "over budget", createdAt: "2026-12-21T00:00:00.000Z",
};

test("posts payments and attempts with the bearer token", async () => {
  const r = httpReporter(base, "secret");
  await r.payment(payment);
  await r.attempt(attempt);
  expect(received.slice(-2)).toEqual([
    { url: "/payments", auth: "Bearer secret", body: payment },
    { url: "/attempts", auth: "Bearer secret", body: attempt },
  ]);
});

test("never throws when the API fails or is unreachable", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  await expect(httpReporter(`${base}/fail`, "s").payment(payment)).resolves.toBeUndefined();
  await expect(httpReporter("http://127.0.0.1:1", "s").attempt(attempt)).resolves.toBeUndefined();
  expect(warn).toHaveBeenCalledTimes(2);
  warn.mockRestore();
});
