import { beforeEach, describe, expect, test } from "vitest";
import request from "supertest";
import type { AttemptRecord, PaymentRecord } from "@leash/shared";
import { createDb, type Db } from "./db/client.ts";
import { payments } from "./db/schema.ts";
import { createApp } from "./app.ts";
import { confirmPending } from "./confirm.ts";
import { getNetwork } from "@leash/shared";

const TOKEN = "write-secret";
const SELLER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const OTHER = "GCOTHERSELLERXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX";
const AGENT = "CBER2BFOGXZYR6P2ADLUVKPGMFIEIZUJSG6E26I6CG73E3J4MA5HTWH4";
const XLM = getNetwork("testnet").tokens.XLM;

const pay = (n: number, over: Partial<PaymentRecord> = {}): PaymentRecord => ({
  txHash: n.toString(16).padStart(64, "0"), network: "testnet", protocol: "x402", payer: AGENT, payTo: SELLER,
  token: XLM, amount: "10000000", route: "/weather", createdAt: "2026-12-24T10:00:00.000Z", ...over,
});

let db: Db;
beforeEach(async () => {
  db = await createDb({ memory: true });
});

const app = (deps: Parameters<typeof createApp>[1]["deps"] = {}) => createApp(db, { writeToken: TOKEN, network: "testnet", deps });
const post = (path: string, body: unknown, token = TOKEN) => request(app()).post(path).set("Authorization", `Bearer ${token}`).send(body as object);
const confirmAll = async () => confirmPending(db, getNetwork("testnet"), async () => ({ status: "SUCCESS" }));

describe("writes", () => {
  test("POST without the bearer token is 401", async () => {
    expect((await request(app()).post("/payments").send(pay(1))).status).toBe(401);
    expect((await post("/attempts", {}, "wrong")).status).toBe(401);
  });

  test("the same tx_hash posted twice keeps one row", async () => {
    expect((await post("/payments", pay(1))).status).toBe(201);
    expect((await post("/payments", pay(1))).status).toBe(201);
    expect(await db.select().from(payments)).toHaveLength(1);
  });

  test("a malformed payment is 400", async () => {
    expect((await post("/payments", { ...pay(1), amount: "1.5" })).status).toBe(400);
  });
});

describe("seller view", () => {
  test("sums only that seller's confirmed payments", async () => {
    await post("/payments", pay(1));
    await post("/payments", pay(2, { protocol: "mpp", payer: "" }));
    await post("/payments", pay(3, { payTo: OTHER }));
    await confirmAll();
    await post("/payments", pay(4)); // still unconfirmed
    const res = await request(app()).get(`/sellers/${SELLER}`);
    expect(res.status).toBe(200);
    expect(res.body.totals).toEqual({ count: 2, amount: "20000000" });
    expect(res.body.byProtocol).toEqual({ x402: { count: 1, amount: "10000000" }, mpp: { count: 1, amount: "10000000" } });
    expect(res.body.byDay).toEqual([{ day: "2026-12-24", count: 2, amount: "20000000" }]);
    expect(res.body.topPayers[0]).toEqual({ payer: AGENT, count: 1, amount: "10000000" });
    expect(res.body.payments).toHaveLength(2);
  });
});

describe("confirmPending", () => {
  test("SUCCESS confirms, FAILED deletes, recent NOT_FOUND waits, stale NOT_FOUND deletes", async () => {
    const old = new Date(Date.now() - 11 * 60_000).toISOString();
    await post("/payments", pay(1));
    await post("/payments", pay(2));
    await post("/payments", pay(3, { createdAt: new Date().toISOString() }));
    await post("/payments", pay(4, { createdAt: old }));
    const status: Record<string, string> = { [pay(1).txHash]: "SUCCESS", [pay(2).txHash]: "FAILED", [pay(3).txHash]: "NOT_FOUND", [pay(4).txHash]: "NOT_FOUND" };
    const changed = await confirmPending(db, getNetwork("testnet"), async (h) => ({ status: status[h] }));
    expect(changed).toBe(3);
    const rows = await db.select().from(payments);
    expect(rows.map((r) => [r.txHash, r.confirmed]).sort()).toEqual([[pay(1).txHash, true], [pay(3).txHash, false]].sort());
  });
});

describe("agent view", () => {
  const attempt = (outcome: AttemptRecord["outcome"]): AttemptRecord => ({
    agent: AGENT, network: "testnet", url: "http://x/weather", amount: "10000000", token: XLM, outcome, createdAt: new Date().toISOString(),
  });

  test("returns the agent, its live budget and newest attempts first", async () => {
    await post("/agents", { address: AGENT, network: "testnet", token: XLM, ruleId: 1, limit: "25000000", label: "demo" });
    await post("/attempts", attempt("paid"));
    await post("/attempts", attempt("blocked_sdk"));
    const res = await request(
      app({ readBudget: async () => ({ token: XLM, limit: 25_000_000n, spent: 10_000_000n, remaining: 15_000_000n, periodLedgers: 17280, resetsInLedgers: 100 }) }),
    ).get(`/agents/${AGENT}`);
    expect(res.status).toBe(200);
    expect(res.body.agent).toMatchObject({ address: AGENT, ruleId: 1, limit: "25000000", label: "demo" });
    expect(res.body.budget).toEqual({ token: XLM, limit: "25000000", spent: "10000000", remaining: "15000000", periodLedgers: 17280, resetsInLedgers: 100 });
    expect(res.body.attempts.map((a: AttemptRecord) => a.outcome)).toEqual(["blocked_sdk", "paid"]);
  });

  test("an RPC failure omits the budget and says why", async () => {
    await post("/agents", { address: AGENT, network: "testnet", token: XLM, ruleId: 1, limit: "25000000", label: "demo" });
    const res = await request(app({ readBudget: async () => { throw new Error("rpc down"); } })).get(`/agents/${AGENT}`);
    expect(res.status).toBe(200);
    expect(res.body.budget).toBeUndefined();
    expect(res.body.budgetError).toBe("rpc down");
  });

  test("an unknown agent is 404", async () => {
    expect((await request(app()).get(`/agents/${AGENT}`)).status).toBe(404);
  });
});

test("GET /payments lists newest first with a limit", async () => {
  await post("/payments", pay(1, { createdAt: "2026-12-24T10:00:00.000Z" }));
  await post("/payments", pay(2, { createdAt: "2026-12-24T11:00:00.000Z" }));
  await confirmAll();
  const res = await request(app()).get("/payments?limit=1");
  expect(res.body.payments.map((p: PaymentRecord) => p.txHash)).toEqual([pay(2).txHash]);
  expect(res.body.payments[0].explorer).toBe(`https://stellar.expert/explorer/testnet/tx/${pay(2).txHash}`);
});

test("mainnet payments link to the public explorer", async () => {
  await post("/payments", pay(5, { network: "mainnet" }));
  await confirmPending(db, { ...getNetwork("testnet"), name: "mainnet" } as never, async () => ({ status: "SUCCESS" }));
  const res = await request(app()).get("/payments");
  expect(res.body.payments[0].explorer).toBe(`https://stellar.expert/explorer/public/tx/${pay(5).txHash}`);
});

describe("config", () => {
  test("GET /config names the network and the demo agent and seller", async () => {
    const res = await request(createApp(db, { writeToken: TOKEN, network: "testnet", demo: { agent: AGENT, seller: SELLER } })).get("/config");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ network: "testnet", networks: ["testnet"], runAgent: false, demoAgent: AGENT, demoSeller: SELLER });
  });

  test("GET /config without demo addresses returns nulls", async () => {
    expect((await request(app()).get("/config")).body).toEqual({ network: "testnet", networks: ["testnet"], runAgent: false, demoAgent: null, demoSeller: null });
  });
});

describe("timestamps", () => {
  test("reads return createdAt as ISO 8601 (Safari cannot parse Postgres' text form)", async () => {
    await post("/payments", pay(9));
    await post("/agents", { address: AGENT, network: "testnet", token: XLM, ruleId: 1, limit: "25000000", label: "" });
    await post("/attempts", { agent: AGENT, network: "testnet", url: "http://x/weather", amount: "10000000", token: XLM, outcome: "paid", txHash: pay(9).txHash, createdAt: "2026-12-24T10:00:00.000Z" });
    await confirmAll();
    const iso = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
    const ok = app({ readBudget: async () => ({ token: XLM, limit: 1n, spent: 0n, remaining: 1n, periodLedgers: 17280, resetsInLedgers: 0 }) });
    expect((await request(ok).get("/payments")).body.payments[0].createdAt).toMatch(iso);
    expect((await request(ok).get(`/sellers/${SELLER}`)).body.payments[0].createdAt).toMatch(iso);
    expect((await request(ok).get(`/agents/${AGENT}`)).body.attempts[0].createdAt).toMatch(iso);
  });
});
