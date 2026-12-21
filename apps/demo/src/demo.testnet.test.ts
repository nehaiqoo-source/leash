import { afterAll, expect, test } from "vitest";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { getNetwork, httpReporter } from "@leash/shared";
import { createApp } from "@leash/api";
import { createDb } from "@leash/api/db";
import { confirmPending } from "@leash/api/confirm";
import { setup } from "./setup.ts";
import { createSellerApp } from "./seller.ts";
import { registerAgent, runAgent } from "./agent.ts";

const servers: Server[] = [];
afterAll(() => servers.forEach((s) => s.close()));
const listen = async (app: { listen: (p: number) => Server }) => {
  const s = app.listen(0);
  servers.push(s);
  await new Promise((r) => s.once("listening", r));
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
};

test("setup + seller + api + agent: 2 paid, 1 blocked, 2 confirmed payments", async () => {
  const env = await setup({}, { log: () => {} });
  const db = await createDb({ memory: true });
  env.API_URL = await listen(createApp(db, { writeToken: env.WRITE_TOKEN, network: "testnet" }));
  const reporter = httpReporter(env.API_URL, env.WRITE_TOKEN);
  env.SELLER_URL = await listen(createSellerApp(env, reporter));

  await registerAgent(env);
  const results = await runAgent(env, reporter, () => {});
  expect(results.map((r) => r.outcome)).toEqual(["paid", "paid", "blocked"]);

  expect(await confirmPending(db, getNetwork("testnet"))).toBe(2);
  const agent = await (await fetch(`${env.API_URL}/agents/${env.WALLET_ADDRESS}`)).json();
  expect(agent.attempts.map((a: { outcome: string }) => a.outcome).sort()).toEqual(["blocked_sdk", "paid", "paid"]);
  expect(agent.budget.spent).toBe("20000001");
  const seller = await (await fetch(`${env.API_URL}/sellers/${env.SELLER_ADDRESS}`)).json();
  expect(seller.totals).toEqual({ count: 2, amount: "20000000" });
});
