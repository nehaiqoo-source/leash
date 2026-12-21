import { Router } from "express";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import type { NetworkName } from "@leash/shared";
import type { Budget } from "@leash/wallet";
import type { Db } from "../db/client.ts";
import { agents, attempts, payments } from "../db/schema.ts";

export type ReadBudget = (o: { network: NetworkName; address: string; ruleId: number; token: string }) => Promise<Budget>;

const PAYMENT_COLUMNS = {
  txHash: payments.txHash, network: payments.network, protocol: payments.protocol, payer: payments.payer,
  payTo: payments.payTo, token: payments.token, amount: payments.amount, route: payments.route,
  facilitator: payments.facilitator, source: payments.source, createdAt: payments.createdAt,
};

/** Postgres returns "2026-12-21 15:25:54.003+00"; browsers only reliably parse ISO 8601. */
export const iso = (t: string): string => new Date(t.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00")).toISOString();

/** stellar.expert link for a payment row (no RPC needed, works for mainnet too). */
const withExplorer = <T extends { txHash: string; network: string; createdAt: string }>(p: T) => ({
  ...p,
  createdAt: iso(p.createdAt),
  explorer: `https://stellar.expert/explorer/${p.network === "mainnet" ? "public" : "testnet"}/tx/${p.txHash}`,
});

const sum = sql<string>`coalesce(sum(${payments.amount}), 0)::text`;
const count = sql<number>`count(*)::int`;

export function readRoutes(db: Db, readBudget: ReadBudget): Router {
  const r = Router();

  r.get("/payments", async (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const rows = await db.select(PAYMENT_COLUMNS).from(payments).where(eq(payments.confirmed, true)).orderBy(desc(payments.createdAt)).limit(limit);
    res.json({ payments: rows.map(withExplorer) });
  });

  r.get("/sellers/:address", async (req, res) => {
    const mine = and(eq(payments.payTo, req.params.address), eq(payments.confirmed, true));
    const day = sql<string>`to_char(${payments.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`;
    const [totals] = await db.select({ count, amount: sum }).from(payments).where(mine);
    const byDay = await db.select({ day, count, amount: sum }).from(payments).where(mine).groupBy(day).orderBy(day);
    const protocols = await db.select({ protocol: payments.protocol, count, amount: sum }).from(payments).where(mine).groupBy(payments.protocol);
    const topPayers = await db
      .select({ payer: payments.payer, count, amount: sum })
      .from(payments)
      .where(and(mine, ne(payments.payer, "")))
      .groupBy(payments.payer)
      .orderBy(desc(sql`sum(${payments.amount})`))
      .limit(10);
    const recent = await db.select(PAYMENT_COLUMNS).from(payments).where(mine).orderBy(desc(payments.createdAt)).limit(50);
    res.json({
      totals,
      byDay,
      byProtocol: Object.fromEntries(protocols.map(({ protocol, ...rest }) => [protocol, rest])),
      topPayers,
      payments: recent.map(withExplorer),
    });
  });

  r.get("/agents/:address", async (req, res) => {
    const [agent] = await db.select().from(agents).where(eq(agents.address, req.params.address));
    if (!agent) {
      res.status(404).json({ error: "unknown agent" });
      return;
    }
    const recent = await db.select().from(attempts).where(eq(attempts.agent, agent.address)).orderBy(desc(attempts.id)).limit(50);
    let budget: Record<string, unknown> | undefined;
    let budgetError: string | undefined;
    try {
      const b = await readBudget({ network: agent.network as NetworkName, address: agent.address, ruleId: agent.ruleId, token: agent.token });
      budget = { token: b.token, limit: b.limit.toString(), spent: b.spent.toString(), remaining: b.remaining.toString(), periodLedgers: b.periodLedgers, resetsInLedgers: b.resetsInLedgers };
    } catch (err) {
      budgetError = (err as Error).message;
    }
    res.json({ agent, budget, budgetError, attempts: recent.map((a) => ({ ...a, createdAt: iso(a.createdAt) })) });
  });

  return r;
}
