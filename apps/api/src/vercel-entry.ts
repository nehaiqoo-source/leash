// Bundled by scripts/vercel-build.ts into the /api Vercel function. Needs DATABASE_URL (Neon) and WRITE_TOKEN.
// With the live demo's keys set (AGENT_SECRET, WALLET_ADDRESS, AGENT_RULE_ID, SELLER_ADDRESS, FACILITATOR_SECRET,
// MPP_SECRET_KEY) it also serves the demo seller at /api/seller and the "Run the agent" button at /api/run-agent.
// The owner key is never here: the worst a leaked agent key can do is the wallet's daily limit.
import type { IncomingMessage, ServerResponse } from "node:http";
import { getNetwork, toBaseUnits, type NetworkName } from "@leash/shared";
import { Agent } from "@leash/wallet";
import { createDb } from "./db/client.ts";
import { agents } from "./db/schema.ts";
import { createVercelApp } from "./vercel.ts";
import { PUBLISHED, seedFacilitators } from "./indexer/seed-facilitators.ts";
import { dbReporter } from "./live/reporter.ts";
import { topUpWallet } from "./live/topup.ts";
import { runAgentRoutes, topUpRoute } from "./routes/run-agent.ts";
// The seller lives with the demo app; the bundle pulls it in so the live site needs no second deployment.
import { createSellerApp } from "../../demo/src/seller.ts";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set (add Neon from the Vercel Marketplace)");
if (!process.env.WRITE_TOKEN) throw new Error("WRITE_TOKEN is not set");
const env = process.env as Record<string, string>;
const network = (env.NETWORK ?? "testnet") as NetworkName;

const db = await createDb();
await seedFacilitators(db, PUBLISHED);

const live = ["AGENT_SECRET", "WALLET_ADDRESS", "AGENT_RULE_ID", "SELLER_ADDRESS", "FACILITATOR_SECRET", "MPP_SECRET_KEY"].every((k) => env[k]);
let liveParts: Pick<Parameters<typeof createVercelApp>[1], "seller" | "routers"> = {};
if (live) {
  const reporter = dbReporter(db);
  const token = env.TOKEN || "XLM";
  const ruleId = Number(env.AGENT_RULE_ID);
  const net = getNetwork(network);
  const agent = Agent.connect({ network, address: env.WALLET_ADDRESS, agentSecret: env.AGENT_SECRET, ruleId, token, reporter });
  await db
    .insert(agents)
    .values({ address: env.WALLET_ADDRESS, network, token: net.tokens.XLM, ruleId, limit: toBaseUnits(env.LIVE_DAILY_LIMIT || "2.5").toString(), label: "Live demo agent" })
    .onConflictDoUpdate({ target: agents.address, set: { ruleId } });
  liveParts = {
    seller: createSellerApp(env, reporter),
    routers: [
      runAgentRoutes(db, {
        agent,
        token,
        sellerUrl: (req) => `https://${req.headers["x-forwarded-host"] ?? req.headers.host}/api/seller/weather`,
      }),
      topUpRoute(env.WRITE_TOKEN, () => topUpWallet(net, env.WALLET_ADDRESS)),
    ],
  };
}

const app = createVercelApp(db, {
  writeToken: env.WRITE_TOKEN,
  network,
  demo: { agent: env.DEMO_AGENT || (live ? env.WALLET_ADDRESS : undefined), seller: env.DEMO_SELLER || (live ? env.SELLER_ADDRESS : undefined) },
  runAgent: live,
  ...liveParts,
});

export default function handler(req: IncomingMessage, res: ServerResponse) {
  app(req as never, res as never);
}
