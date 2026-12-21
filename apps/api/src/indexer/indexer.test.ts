import { beforeEach, describe, expect, test, vi } from "vitest";
import request from "supertest";
import { getNetwork } from "@leash/shared";
import { createDb, type Db } from "../db/client.ts";
import { payments } from "../db/schema.ts";
import { createApp } from "../app.ts";
import { classify, type FacilitatorInfo } from "./classify.ts";
import { pollNetwork, type HorizonOp, type OpsSource } from "./poll.ts";
import { seedFacilitators } from "./seed-facilitators.ts";

const FAC = "GAPDKPI7QBRD2M7P7UAUW4R4TGBIOJ4P4VBSXLHWJWB5MYFNEW7FH7QY";
const AGENT = "CB6RHIWI4E3ZSHSQ47DIPHQSABPVV7EIZGKPLMMMY7FJXJ4D3CJLQXHJ";
const SELLER = "GAZLAZN7FBXNACD6IIEHX6YCLTDJZ3RNYCSQONCIZEJQKYYVYNSSCELL";
const net = getNetwork("testnet");
const facs = new Map<string, FacilitatorInfo>([[FAC, { name: "Leash demo", protocol: "x402" }]]);

describe("classify", () => {
  test("matches the fee source before the tx source", () => {
    expect(classify({ source: "GOTHER", feeSource: FAC }, facs)).toEqual({ protocol: "x402", facilitator: FAC });
    expect(classify({ source: FAC, feeSource: "GOTHER" }, facs)).toBeNull();
  });
  test("falls back to the tx source and returns null for unknown accounts", () => {
    expect(classify({ source: FAC }, facs)).toEqual({ protocol: "x402", facilitator: FAC });
    expect(classify({ source: "GUNKNOWN" }, facs)).toBeNull();
  });
});

const op = (n: number, tx: string, over: Partial<HorizonOp> = {}): HorizonOp => ({
  paging_token: String(1000 + n), type: "invoke_host_function", transaction_hash: tx, transaction_successful: true,
  created_at: "2026-12-21T15:00:00Z", source_account: FAC,
  asset_balance_changes: [{ asset_type: "native", type: "transfer", from: AGENT, to: SELLER, amount: "1.0000000" }],
  transaction: { source_account: FAC, fee_account: FAC }, ...over,
});
const TX1 = "a".repeat(64);
const TX2 = "b".repeat(64);

let db: Db;
beforeEach(async () => {
  db = await createDb({ memory: true });
  await seedFacilitators(db, [{ address: FAC, network: "testnet", name: "Leash demo", protocol: "x402" }]);
});

describe("pollNetwork", () => {
  test("stores one detected payment per transaction and resumes from the last op next time", async () => {
    const ops: OpsSource = vi.fn(async () => [
      op(1, TX1),
      op(2, TX1, { asset_balance_changes: [{ asset_type: "native", type: "transfer", from: AGENT, to: SELLER, amount: "0.5000000" }] }),
      op(3, TX2, { asset_balance_changes: [{ asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5", type: "transfer", from: AGENT, to: SELLER, amount: "0.0100000" }] }),
      op(4, "c".repeat(64), { type: "payment", asset_balance_changes: undefined }),
      op(5, "d".repeat(64), { asset_balance_changes: [{ asset_type: "native", type: "mint", from: "", to: SELLER, amount: "5.0000000" }] }),
    ]);
    const r = await pollNetwork(db, net, ops, { minIntervalMs: 15_000, now: () => 1_000_000 });
    expect(r.stale).toBe(false);

    const rows = await db.select().from(payments);
    expect(rows).toHaveLength(2);
    const one = rows.find((p) => p.txHash === TX1)!;
    expect(one).toMatchObject({ source: "detected", confirmed: true, protocol: "x402", facilitator: FAC, payer: AGENT, payTo: SELLER, amount: "10000000", token: net.tokens.XLM, network: "testnet" });
    expect(rows.find((p) => p.txHash === TX2)!.token).toBe(net.tokens.USDC);

    await pollNetwork(db, net, ops, { minIntervalMs: 15_000, now: () => 1_000_000 + 20_000 });
    expect(ops).toHaveBeenLastCalledWith(FAC, "1005");
  });

  test("a second poll within the interval makes no call", async () => {
    const ops: OpsSource = vi.fn(async () => []);
    const first = await pollNetwork(db, net, ops, { minIntervalMs: 15_000, now: () => 1_000_000 });
    const second = await pollNetwork(db, net, ops, { minIntervalMs: 15_000, now: () => 1_000_000 + 14_000 });
    expect(ops).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
  });

  test("Horizon failing marks the numbers stale instead of throwing", async () => {
    const ops: OpsSource = async () => {
      throw new Error("503");
    };
    expect(await pollNetwork(db, net, ops, { minIntervalMs: 15_000, now: () => 1_000_000 })).toMatchObject({ stale: true });
  });
});

describe("GET /network/stats", () => {
  test("never adds amounts of different tokens together", async () => {
    const usdc = { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5", type: "transfer", from: AGENT, to: SELLER, amount: "0.0100000" };
    await pollNetwork(db, net, async () => [op(1, TX1), op(2, TX2, { asset_balance_changes: [usdc] })], { minIntervalMs: 0, now: () => 1 });
    const app = createApp(db, { writeToken: "t", network: "testnet", deps: { networkOps: () => async () => [] } });
    const res = await request(app).get("/network/stats?network=testnet");
    expect(res.body.volume).toEqual([
      { token: net.tokens.USDC, count: 1, amount: "100000" },
      { token: net.tokens.XLM, count: 1, amount: "10000000" },
    ]);
  });

  test("answers 200 with stored totals when Horizon is down", async () => {
    await pollNetwork(db, net, async () => [op(1, TX1), op(2, TX2)], { minIntervalMs: 0, now: () => 1 });
    const down: OpsSource = async () => {
      throw new Error("timeout");
    };
    const app = createApp(db, { writeToken: "t", network: "testnet", deps: { networkOps: () => down } });
    const res = await request(app).get("/network/stats?network=testnet");
    expect(res.status).toBe(200);
    expect(res.body.stale).toBe(true);
    expect(res.body.totals).toEqual({ count: 2, payers: 1, sellers: 1 });
    expect(res.body.volume).toEqual([{ token: net.tokens.XLM, count: 2, amount: "20000000" }]);
    expect(res.body.byFacilitator).toEqual([{ facilitator: FAC, name: "Leash demo", protocol: "x402", count: 2 }]);
    expect(res.body.byDay).toEqual([{ day: "2026-12-21", count: 2 }]);
    expect(res.body.knownAccounts).toBe(1);
  });

  test("an unknown network is 400", async () => {
    const app = createApp(db, { writeToken: "t", network: "testnet", deps: { networkOps: () => async () => [] } });
    expect((await request(app).get("/network/stats?network=moon")).status).toBe(400);
  });

  test("GET /facilitators lists the known accounts", async () => {
    const app = createApp(db, { writeToken: "t", network: "testnet" });
    expect((await request(app).get("/facilitators")).body).toEqual({ facilitators: [{ address: FAC, network: "testnet", name: "Leash demo", protocol: "x402" }] });
  });
});
