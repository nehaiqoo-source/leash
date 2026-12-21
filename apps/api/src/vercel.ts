import express, { type Router } from "express";
import { getNetwork, type NetworkName } from "@leash/shared";
import { createApp, type AppOptions } from "./app.ts";
import { confirmPending } from "./confirm.ts";
import type { Db } from "./db/client.ts";

export interface VercelOptions extends AppOptions {
  /** Serverless has no timers: reads confirm pending payments at most this often. Default 10 s. */
  confirmEveryMs?: number;
  confirm?: () => Promise<unknown>;
  /** Extra API routes (the live demo's run-agent and top-up), mounted under /api. */
  routers?: Router[];
  /** The live demo seller, mounted at /api/seller. */
  seller?: express.Express;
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
  if (o.seller) outer.use("/api/seller", o.seller);
  for (const r of o.routers ?? []) outer.use("/api", r);
  outer.use("/api", createApp(db, o));
  return outer;
}
