import { Router } from "express";
import { and, asc, count as countFn, eq, gte, ne, sql } from "drizzle-orm";
import { getNetwork, type NetworkConfig, type NetworkName } from "@leash/shared";
import type { Db } from "../db/client.ts";
import { facilitators, payments } from "../db/schema.ts";
import { pollNetwork, type OpsSource } from "../indexer/poll.ts";
import { BadRequest } from "../validate.ts";

export type NetworkOps = (net: NetworkConfig) => OpsSource;

/** Networks the API can index: testnet always, mainnet (read-only) once MAINNET_RPC_URL is set. */
export function indexedNetworks(): NetworkName[] {
  return process.env.MAINNET_RPC_URL ? ["testnet", "mainnet"] : ["testnet"];
}

const sum = sql<string>`coalesce(sum(${payments.amount}), 0)::text`;
const count = sql<number>`count(*)::int`;

export function networkRoutes(db: Db, defaultNetwork: NetworkName, opsFor: NetworkOps, minIntervalMs = 15_000): Router {
  const r = Router();

  r.get("/network/stats", async (req, res) => {
    const name = String(req.query.network ?? defaultNetwork) as NetworkName;
    if (!indexedNetworks().includes(name)) {
      throw new BadRequest(`network must be one of: ${indexedNetworks().join(", ")}`);
    }
    const net = getNetwork(name);
    const { stale, polledAt } = await pollNetwork(db, net, opsFor(net), { minIntervalMs });

    const onNet = and(eq(payments.network, name), eq(payments.confirmed, true));
    const [totals] = await db
      .select({
        count,
        payers: sql<number>`count(distinct ${payments.payer}) filter (where ${payments.payer} <> '')::int`,
        sellers: sql<number>`count(distinct ${payments.payTo})::int`,
      })
      .from(payments)
      .where(onNet);
    // Volume per token: amounts of different tokens are never added together.
    const volume = await db.select({ token: payments.token, count, amount: sum }).from(payments).where(onNet).groupBy(payments.token).orderBy(sql`count(*) desc`, asc(payments.token));
    const byFac = await db
      .select({ facilitator: payments.facilitator, protocol: payments.protocol, name: facilitators.name, count })
      .from(payments)
      .leftJoin(facilitators, eq(facilitators.address, payments.facilitator))
      .where(onNet)
      .groupBy(payments.facilitator, payments.protocol, facilitators.name)
      .orderBy(sql`count(*) desc`);
    const day = sql<string>`to_char(${payments.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`;
    const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
    const byDay = await db.select({ day, count }).from(payments).where(and(onNet, gte(payments.createdAt, since))).groupBy(day).orderBy(asc(day));
    const [{ known }] = await db.select({ known: countFn() }).from(facilitators).where(eq(facilitators.network, name));

    res.json({
      network: name,
      stale,
      polledAt,
      knownAccounts: Number(known),
      totals,
      volume,
      byFacilitator: byFac.map((f) => ({
        facilitator: f.facilitator,
        name: f.name ?? (f.protocol === "mpp" ? "MPP (reported by Leash sellers)" : "Reported by Leash sellers"),
        protocol: f.protocol,
        count: f.count,
      })),
      byDay,
    });
  });

  r.get("/facilitators", async (_req, res) => {
    const rows = await db.select().from(facilitators).where(ne(facilitators.address, "")).orderBy(asc(facilitators.network), asc(facilitators.name));
    res.json({ facilitators: rows });
  });

  return r;
}
