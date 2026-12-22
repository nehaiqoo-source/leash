import type { Server } from "node:http";
import express from "express";
import { afterEach, expect, test } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { getNetwork, signMessage } from "@leash/shared";
import type { AgentRule } from "@leash/wallet";
import { onError } from "../app.ts";
import { createDb } from "../db/client.ts";
import { agents, attempts } from "../db/schema.ts";
import { walletRoutes, type WalletDeps } from "./wallets.ts";

const net = getNetwork("testnet");
const ADDRESS = "CB6RHIWI4E3ZSHSQ47DIPHQSABPVV7EIZGKPLMMMY7FJXJ4D3CJLQXHJ";
const agent = Keypair.random();
const goodRule: AgentRule = { token: net.tokens.XLM, signer: agent.publicKey(), hasSpendingLimit: true, limit: 25_000_000n };
const servers: Server[] = [];
afterEach(() => servers.splice(0).forEach((s) => s.close()));

async function start(o: Partial<WalletDeps> = {}) {
  const db = await createDb({ memory: true });
  const app = express().use(walletRoutes(db, { network: "testnet", readRule: async () => goodRule, ...o })).use(onError);
  const server = app.listen(0);
  servers.push(server);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const post = async (path: string, body: unknown) => {
    const r = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  const register = (kp = agent, over = {}) => {
    const b = { address: ADDRESS, ruleId: 1, agentPublicKey: kp.publicKey(), at: new Date().toISOString(), ...over };
    return post("/wallets", signMessage("register", b, kp.secret()));
  };
  const attempt = (over = {}, kp = agent) =>
    post("/wallets/attempts", signMessage("attempt", { agent: ADDRESS, network: "testnet", url: "https://s/weather", amount: "10000000", token: net.tokens.XLM, outcome: "paid", txHash: "a".repeat(64), createdAt: new Date().toISOString(), ...over }, kp.secret()));
  return { db, post, register, attempt };
}

test("registers a wallet with the limit and token read from the chain", async () => {
  const { db, register } = await start();
  expect((await register()).status).toBe(201);
  expect((await db.select().from(agents))[0]).toMatchObject({ address: ADDRESS, ruleId: 1, limit: "25000000", token: net.tokens.XLM, signer: agent.publicKey() });
});

test("nobody can register a wallet whose agent key they do not hold", async () => {
  const { db, register, post } = await start();
  expect((await register(Keypair.random())).status).toBe(403);
  const forged = signMessage("register", { address: ADDRESS, ruleId: 1, agentPublicKey: agent.publicKey(), at: new Date().toISOString() }, Keypair.random().secret());
  expect((await post("/wallets", forged)).status).toBe(401);
  expect(await db.select().from(agents)).toEqual([]);
});

test("refuses rules without the on-chain spending limit, unknown tokens and stale messages", async () => {
  expect((await (await start({ readRule: async () => ({ ...goodRule, hasSpendingLimit: false }) })).register()).status).toBe(403);
  expect((await (await start({ readRule: async () => ({ ...goodRule, token: ADDRESS }) })).register()).status).toBe(403);
  expect((await (await start({ readRule: async () => { throw new Error("no such rule"); } })).register()).status).toBe(403);
  expect((await (await start()).register(agent, { at: new Date(Date.now() - 3_600_000).toISOString() })).status).toBe(400);
});

test("stores an attempt signed by the registered agent, once", async () => {
  const { db, register, attempt } = await start();
  await register();
  const createdAt = new Date().toISOString();
  expect((await attempt({ createdAt })).status).toBe(201);
  expect((await attempt({ createdAt })).status).toBe(200); // a replay changes nothing
  expect(await db.select().from(attempts)).toHaveLength(1);
});

test("refuses attempts from other keys, unknown wallets, and unsafe values", async () => {
  const { db, register, attempt } = await start();
  expect((await attempt()).status).toBe(401);
  await register();
  expect((await attempt({}, Keypair.random())).status).toBe(401);
  expect((await attempt({ url: "javascript:alert(1)" })).status).toBe(400);
  expect((await attempt({ txHash: "../../evil" })).status).toBe(400);
  expect((await attempt({ reason: "x".repeat(501) })).status).toBe(400);
  expect((await attempt({ createdAt: "2020-01-01T00:00:00Z" })).status).toBe(400);
  expect(await db.select().from(attempts)).toEqual([]);
});

test("one wallet cannot fill the database", async () => {
  const { register, attempt } = await start({ maxAttemptsPerDay: 2 });
  await register();
  const at = (i: number) => new Date(Date.now() - i * 1000).toISOString();
  expect((await attempt({ createdAt: at(1) })).status).toBe(201);
  expect((await attempt({ createdAt: at(2) })).status).toBe(201);
  expect((await attempt({ createdAt: at(3) })).status).toBe(429);
});
