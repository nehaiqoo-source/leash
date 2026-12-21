import express from "express";
import { getNetwork, type NetworkName } from "@leash/shared";
import { createApp, type AppOptions } from "./app.ts";
import { confirmPending } from "./confirm.ts";
import type { Db } from "./db/client.ts";

export interface VercelOptions extends AppOptions {
  /** Serverless has no timers: reads confirm pending payments at most this often. Default 10 s. */
  confirmEveryMs?: number;
  confirm?: () => Promise<unknown>;
}

/** The API mounted at /api, with chain confirmation done lazily on GET requests. */
export function createVercelApp(db: Db, o: VercelOptions): express.Express {
  const confirm = o.confirm ?? (() => confirmPending(db, getNetwork(o.network as NetworkName)));
  const every = o.confirmEveryMs ?? 10_000;
  let last = 0;
  const outer = express();
  outer.get("/api/health", (_req, res) => {
    res.json({ ok: true, network: o.network });
  });
  outer.use("/api", async (req, _res, next) => {
    if (req.method === "GET" && Date.now() - last >= every) {
      last = Date.now();
      try {
        await confirm();
      } catch (err) {
        console.warn("[api] lazy confirm failed:", (err as Error).message);
      }
    }
    next();
  });
  outer.use("/api", createApp(db, o));
  return outer;
}
