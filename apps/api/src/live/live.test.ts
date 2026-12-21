import { expect, test } from "vitest";
import { getNetwork } from "@leash/shared";
import { createDb } from "../db/client.ts";
import { agents } from "../db/schema.ts";
import { liveSellerUrl, upsertLiveAgent } from "./live.ts";

test("the live seller URL comes from configuration, never from a request", () => {
  expect(liveSellerUrl({ LIVE_URL: "https://leash.example/" })).toBe("https://leash.example/api/seller/weather");
  expect(liveSellerUrl({ VERCEL_PROJECT_PRODUCTION_URL: "leash-flame.vercel.app" })).toBe("https://leash-flame.vercel.app/api/seller/weather");
  expect(liveSellerUrl({})).toBeUndefined();
});

test("the live agent row uses the configured token and follows limit and token changes", async () => {
  const db = await createDb({ memory: true });
  const usdc = getNetwork("testnet").tokens.USDC;
  await upsertLiveAgent(db, { address: "CLIVE", network: "testnet", token: "XLM", ruleId: 1, dailyLimit: "2.5" });
  await upsertLiveAgent(db, { address: "CLIVE", network: "testnet", token: "USDC", ruleId: 2, dailyLimit: "5" });
  const [row] = await db.select().from(agents);
  expect(row).toMatchObject({ token: usdc, ruleId: 2, limit: "50000000", label: "Live demo agent" });
});
