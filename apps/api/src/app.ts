import express, { type ErrorRequestHandler } from "express";
import type { NetworkName } from "@leash/shared";
import { readBudget as chainReadBudget } from "@leash/wallet";
import type { Db } from "./db/client.ts";
import { readRoutes, type ReadBudget } from "./routes/reads.ts";
import { indexedNetworks, networkRoutes, type NetworkOps } from "./routes/network.ts";
import { horizonOps } from "./indexer/poll.ts";
import { writeRoutes } from "./routes/writes.ts";
import { walletRoutes } from "./routes/wallets.ts";
import { BadRequest } from "./validate.ts";

export interface AppOptions {
  writeToken: string;
  network: NetworkName;
  /** Demo wallet and seller addresses the dashboard opens by default. */
  demo?: { agent?: string; seller?: string };
  /** true when POST /run-agent is mounted (the live site): the dashboard shows the button. */
  runAgent?: boolean;
  /** Injectable chain access (tests). */
  deps?: { readBudget?: ReadBudget; networkOps?: NetworkOps };
}

export const onError: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof BadRequest || (err as { type?: string }).type === "entity.parse.failed") {
    res.status(400).json({ error: (err as Error).message });
    return;
  }
  console.error("[api]", err);
  res.status(500).json({ error: "internal error" });
};

export function createApp(db: Db, o: AppOptions): express.Express {
  const app = express();
  app.use(walletRoutes(db, { network: o.network }));
  app.use(express.json({ limit: "32kb" }));
  app.get("/config", (_req, res) => {
    res.json({ network: o.network, networks: indexedNetworks(), runAgent: !!o.runAgent, demoAgent: o.demo?.agent || null, demoSeller: o.demo?.seller || null });
  });
  app.use(writeRoutes(db, o.writeToken));
  app.use(readRoutes(db, o.deps?.readBudget ?? chainReadBudget));
  app.use(networkRoutes(db, o.network, o.deps?.networkOps ?? ((net) => horizonOps(net.horizonUrl))));
  app.use(onError);
  return app;
}
