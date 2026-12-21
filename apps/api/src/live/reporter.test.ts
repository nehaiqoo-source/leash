import { expect, test } from "vitest";
import { createDb } from "../db/client.ts";
import { attempts, payments } from "../db/schema.ts";
import { dbReporter } from "./reporter.ts";

test("dbReporter stores payments unconfirmed (once per tx) and attempts, like the HTTP write routes", async () => {
  const db = await createDb({ memory: true });
  const r = dbReporter(db);
  const p = { txHash: "e".repeat(64), network: "testnet" as const, protocol: "x402" as const, payer: "CB6R", payTo: "GAZL", token: "CDLZ", amount: "10000000", route: "/weather", createdAt: "2026-12-21T16:00:00.000Z" };
  await r.payment(p);
  await r.payment(p);
  await r.attempt({ agent: "CB6R", network: "testnet", url: "https://x/api/seller/weather?city=Pune", amount: "10000000", token: "CDLZ", outcome: "blocked_sdk", reason: "over", createdAt: p.createdAt });
  const rows = await db.select().from(payments);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ source: "own", confirmed: false, facilitator: null });
  expect(await db.select().from(attempts)).toHaveLength(1);
});
