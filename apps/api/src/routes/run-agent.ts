// The live site's "Run the agent" button: one paid call by a shared demo agent. Safe to expose publicly because the
// agent's wallet has an on-chain daily limit; a global 10 s throttle keeps it from being hammered.
import { Router } from "express";
import { sql } from "drizzle-orm";
import { fromBaseUnits } from "@leash/shared/amounts";
import { BudgetExceededError, ChainRejectedError, type Agent } from "@leash/wallet";
import type { Db } from "../db/client.ts";
import { bearer } from "./writes.ts";

export interface RunAgentDeps {
  agent: Pick<Agent, "budget" | "fetch">;
  /** URL of the paid weather route. Configured, never taken from the request: the agent pays whoever answers it. */
  sellerUrl: string;
  token?: string;
  cities?: string[];
  random?: () => number;
  throttleMs?: number;
}

const CITIES = ["Delhi", "Mumbai", "Pune", "Bengaluru", "Kolkata", "Chennai", "Jaipur"];
const SECONDS_PER_LEDGER = 5;

/** Takes the global run slot if the last run is older than `ms`. Atomic, so parallel function instances agree. */
async function takeSlot(db: Db, ms: number): Promise<boolean> {
  const now = new Date().toISOString();
  const rows = await db.execute(sql`
    INSERT INTO run_lock (id, at) VALUES ('run-agent', ${now}::timestamptz)
    ON CONFLICT (id) DO UPDATE SET at = excluded.at
    WHERE run_lock.at <= excluded.at - (${ms} * interval '1 millisecond')
    RETURNING id`);
  return ((rows as unknown as { rows?: unknown[] }).rows ?? (rows as unknown as unknown[])).length > 0;
}

export function runAgentRoutes(db: Db, d: RunAgentDeps): Router {
  const r = Router();
  const token = d.token ?? "XLM";
  const cities = d.cities ?? CITIES;

  r.post("/run-agent", async (_req, res) => {
    const throttle = d.throttleMs ?? 10_000;
    if (!(await takeSlot(db, throttle))) {
      res.status(429).json({ outcome: "failed", message: `The agent runs at most once every ${throttle / 1000} seconds. Try again in a moment.` });
      return;
    }
    const city = cities[Math.floor((d.random ?? Math.random)() * cities.length) % cities.length];
    try {
      const { response, payment } = await d.agent.fetch(`${d.sellerUrl}?city=${encodeURIComponent(city)}`);
      if (!payment && !response.ok) {
        res.status(502).json({ outcome: "failed", message: `The run failed: the seller answered HTTP ${response.status}.` });
        return;
      }
      const w = (await response.json().catch(() => ({}))) as { tempC?: number; condition?: string };
      const weather = w.tempC !== undefined ? `${w.tempC}°C, ${w.condition}` : `HTTP ${response.status}`;
      res.json(
        payment
          ? { outcome: "paid", txHash: payment.txHash, message: `Paid ${fromBaseUnits(payment.amount)} ${token} for the weather in ${city}: ${weather}.` }
          : { outcome: "free", message: `The weather in ${city}: ${weather} (no payment was asked for).` },
      );
    } catch (err) {
      if (err instanceof BudgetExceededError) {
        const b = await d.agent.budget().catch(() => undefined);
        const hours = b ? Math.max(1, Math.round((b.resetsInLedgers * SECONDS_PER_LEDGER) / 3600)) : undefined;
        res.json({
          outcome: "blocked_sdk",
          message: `Daily budget used up — the chain would block this too.${hours ? ` Resets in ~${hours}h.` : ""}`,
        });
        return;
      }
      if (err instanceof ChainRejectedError) {
        res.json({ outcome: "blocked_chain", message: "Blocked by the wallet's on-chain spending limit." });
        return;
      }
      res.status(502).json({ outcome: "failed", message: `The run failed: ${(err as Error).message}` });
    }
  });

  return r;
}

export interface TopUpResult {
  toppedUp: boolean;
  /** Wallet balance after the call, human units. */
  balance: string;
  txHash?: string;
}

/** POST /topup (write token): lets the keep-alive job refill the demo wallet from Friendbot when it runs low. */
export function topUpRoute(writeToken: string, topUp: () => Promise<TopUpResult>): Router {
  const r = Router();
  r.post("/topup", bearer(writeToken), async (_req, res) => {
    res.json(await topUp());
  });
  return r;
}
