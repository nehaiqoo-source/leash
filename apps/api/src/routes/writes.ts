import { Router, type RequestHandler } from "express";
import type { Db } from "../db/client.ts";
import { agents, attempts, payments } from "../db/schema.ts";
import { parseAgent, parseAttempt, parsePayment } from "../validate.ts";

export function bearer(token: string): RequestHandler {
  return (req, res, next) => {
    if (!token || req.headers.authorization !== `Bearer ${token}`) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    next();
  };
}

export function writeRoutes(db: Db, writeToken: string): Router {
  const r = Router();
  const auth = bearer(writeToken);

  r.post("/payments", auth, async (req, res) => {
    const p = parsePayment(req.body ?? {});
    await db
      .insert(payments)
      .values({ ...p, facilitator: p.facilitator ?? null, source: "own", confirmed: false })
      .onConflictDoNothing({ target: payments.txHash });
    res.status(201).json({ ok: true });
  });

  r.post("/attempts", auth, async (req, res) => {
    const a = parseAttempt(req.body ?? {});
    await db.insert(attempts).values({ ...a, txHash: a.txHash ?? null, reason: a.reason ?? null });
    res.status(201).json({ ok: true });
  });

  r.post("/agents", auth, async (req, res) => {
    const a = parseAgent(req.body ?? {});
    await db
      .insert(agents)
      .values(a)
      .onConflictDoUpdate({ target: agents.address, set: { network: a.network, token: a.token, ruleId: a.ruleId, limit: a.limit, label: a.label } });
    res.status(201).json({ ok: true });
  });

  return r;
}
