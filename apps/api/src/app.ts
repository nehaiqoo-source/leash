import express, { type ErrorRequestHandler } from "express";
import type { NetworkName } from "@leash/shared";
import { readBudget as chainReadBudget } from "@leash/wallet";
import type { Db } from "./db/client.ts";
import { readRoutes, type ReadBudget } from "./routes/reads.ts";
import { writeRoutes } from "./routes/writes.ts";
import { BadRequest } from "./validate.ts";

export interface AppOptions {
  writeToken: string;
  network: NetworkName;
  /** Demo wallet and seller addresses the dashboard opens by default. */
  demo?: { agent?: string; seller?: string };
  /** Injectable chain access (tests). */
  deps?: { readBudget?: ReadBudget };
}

export function createApp(db: Db, o: AppOptions): express.Express {
  const app = express();
  app.use(express.json({ limit: "32kb" }));
  app.get("/config", (_req, res) => {
    res.json({ network: o.network, demoAgent: o.demo?.agent || null, demoSeller: o.demo?.seller || null });
  });
  app.use(writeRoutes(db, o.writeToken));
  app.use(readRoutes(db, o.deps?.readBudget ?? chainReadBudget));
  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof BadRequest || (err as { type?: string }).type === "entity.parse.failed") {
      res.status(400).json({ error: (err as Error).message });
      return;
    }
    console.error("[api]", err);
    res.status(500).json({ error: "internal error" });
  };
  app.use(onError);
  return app;
}
