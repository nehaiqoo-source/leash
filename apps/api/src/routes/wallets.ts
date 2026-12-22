// Wallets made by visitors in their own browser. These routes are public, so they trust only two things: the agent
// key's signature and the wallet's rule as the chain has it. No key, owner's or agent's, is ever sent here.
import express, { Router } from "express";
import { and, eq, gt, sql } from "drizzle-orm";
import { getNetwork, verifyMessage, type NetworkName, type SignedMessage } from "@leash/shared";
import { readAgentRule, type AgentRule } from "@leash/wallet";
import type { Db } from "../db/client.ts";
import { agents, attempts } from "../db/schema.ts";
import { BadRequest, parseAttempt } from "../validate.ts";
import { storeAttempt } from "./writes.ts";

export interface WalletDeps {
  network: NetworkName;
  readRule?: (o: { network: NetworkName; address: string; ruleId: number }) => Promise<AgentRule>;
  maxAttemptsPerDay?: number;
}

const FRESH_MS = 5 * 60_000;
const DAY_MS = 24 * 3600_000;

function message(body: unknown): SignedMessage {
  const m = (body ?? {}) as Partial<SignedMessage>;
  if (typeof m.payload !== "string" || typeof m.signature !== "string") throw new BadRequest("invalid message");
  return m as SignedMessage;
}

/** The unverified content, only to learn whose key to check it against. */
function claimed(m: SignedMessage): Record<string, unknown> {
  try {
    const b = JSON.parse(m.payload) as unknown;
    if (b && typeof b === "object") return b as Record<string, unknown>;
  } catch {}
  throw new BadRequest("invalid payload");
}

const fresh = (at: unknown) => typeof at === "string" && Math.abs(Date.now() - Date.parse(at)) <= FRESH_MS;
function need(ok: boolean, what: string) {
  if (!ok) throw new BadRequest(`invalid ${what}`);
}

export function walletRoutes(db: Db, d: WalletDeps): Router {
  const r = Router();
  const readRule = d.readRule ?? readAgentRule;
  const maxPerDay = d.maxAttemptsPerDay ?? 500;
  const tokens = Object.values(getNetwork(d.network).tokens);
  const json = express.json({ limit: "8kb" });

  r.post("/wallets", json, async (req, res) => {
    const m = message(req.body);
    const key = claimed(m).agentPublicKey;
    const b = typeof key === "string" ? verifyMessage("register", m, key) : undefined;
    if (!b) return void res.status(401).json({ error: "bad signature" });
    need(typeof b.address === "string" && /^C[A-Z2-7]{55}$/.test(b.address), "address");
    need(Number.isInteger(b.ruleId) && (b.ruleId as number) >= 0, "ruleId");
    need(fresh(b.at), "at");
    const address = b.address as string;
    const ruleId = b.ruleId as number;

    const rule = await readRule({ network: d.network, address, ruleId }).catch(() => undefined);
    if (!rule || rule.signer !== key || !rule.hasSpendingLimit || !tokens.includes(rule.token)) {
      return void res.status(403).json({ error: "the wallet has no such agent rule with a daily limit" });
    }
    const row = { network: d.network, token: rule.token, ruleId, limit: rule.limit.toString(), signer: rule.signer };
    await db.insert(agents).values({ address, label: "", ...row }).onConflictDoUpdate({ target: agents.address, set: row });
    res.status(201).json({ ok: true });
  });

  r.post("/wallets/attempts", json, async (req, res) => {
    const m = message(req.body);
    const address = claimed(m).agent;
    const [agent] = typeof address === "string" ? await db.select().from(agents).where(eq(agents.address, address)) : [];
    const b = agent?.signer ? verifyMessage("attempt", m, agent.signer) : undefined;
    if (!b) return void res.status(401).json({ error: "bad signature" });
    const a = parseAttempt(b);
    need(a.network === d.network, "network");
    need(/^https?:\/\//.test(a.url) && a.url.length <= 500, "url");
    need(!a.txHash || /^[0-9a-f]{64}$/.test(a.txHash), "txHash");
    need(tokens.includes(a.token), "token");
    need((a.reason?.length ?? 0) <= 500, "reason");
    need(fresh(a.createdAt), "createdAt");

    const mine = eq(attempts.agent, agent.address);
    const [seen] = await db.select({ id: attempts.id }).from(attempts).where(and(mine, eq(attempts.createdAt, a.createdAt)));
    if (seen) return void res.json({ ok: true });
    const since = new Date(Date.now() - DAY_MS).toISOString();
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(attempts).where(and(mine, gt(attempts.createdAt, since)));
    if (n >= maxPerDay) return void res.status(429).json({ error: "too many attempts today" });
    await storeAttempt(db, a);
    res.status(201).json({ ok: true });
  });

  return r;
}
