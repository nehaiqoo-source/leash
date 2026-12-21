// Network indexer: finds x402/MPP payments on Stellar by reading the operations of known facilitator accounts on
// Horizon. Lazy: a call does nothing if the last poll is fresher than minIntervalMs (serverless has no timers).
import { Asset } from "@stellar/stellar-sdk";
import { eq } from "drizzle-orm";
import { toBaseUnits, type NetworkConfig, type Protocol } from "@leash/shared";
import type { Db } from "../db/client.ts";
import { cursor, facilitatorCursors, facilitators, payments } from "../db/schema.ts";
import { classify, type FacilitatorInfo } from "./classify.ts";

/** The fields of a Horizon operation record (with join=transactions) the indexer reads. */
export interface HorizonOp {
  paging_token: string;
  type: string;
  transaction_hash: string;
  transaction_successful?: boolean;
  created_at: string;
  source_account: string;
  asset_balance_changes?: { asset_type: string; asset_code?: string; asset_issuer?: string; type: string; from: string; to: string; amount: string }[];
  transaction?: { source_account: string; fee_account?: string };
}

/** Operations of `account` after `pagingToken`, oldest first (no token: its most recent ones). */
export type OpsSource = (account: string, pagingToken?: string) => Promise<HorizonOp[]>;

export const PAGE = 200;

export function horizonOps(horizonUrl: string, fetchImpl: typeof fetch = fetch): OpsSource {
  return async (account, pagingToken) => {
    const q = pagingToken ? `order=asc&cursor=${encodeURIComponent(pagingToken)}` : "order=desc";
    const res = await fetchImpl(`${horizonUrl}/accounts/${account}/operations?${q}&limit=${PAGE}&join=transactions`, { signal: AbortSignal.timeout(8000) });
    if (res.status === 404) return []; // account not created on this network
    if (!res.ok) throw new Error(`Horizon answered ${res.status}`);
    const records = ((await res.json()) as { _embedded: { records: HorizonOp[] } })._embedded.records;
    return pagingToken ? records : records.reverse();
  };
}

export interface PollResult {
  stale: boolean;
  polledAt: string;
}

const tokenId = (c: NonNullable<HorizonOp["asset_balance_changes"]>[number], passphrase: string): string =>
  (c.asset_type === "native" ? Asset.native() : new Asset(c.asset_code!, c.asset_issuer!)).contractId(passphrase);

export async function pollNetwork(
  db: Db,
  net: NetworkConfig,
  source: OpsSource,
  opts: { minIntervalMs: number; now?: () => number; maxPages?: number },
): Promise<PollResult> {
  const now = opts.now ?? Date.now;
  const [last] = await db.select().from(cursor).where(eq(cursor.network, net.name));
  if (last && now() - new Date(last.polledAt).getTime() < opts.minIntervalMs) {
    return { stale: last.stale, polledAt: new Date(last.polledAt).toISOString() };
  }
  const polledAt = new Date(now()).toISOString();
  const mark = async (stale: boolean) => {
    await db
      .insert(cursor)
      .values({ network: net.name, ledger: 0, polledAt, stale })
      .onConflictDoUpdate({ target: cursor.network, set: { polledAt, stale } });
    return { stale, polledAt };
  };

  try {
    const known = await db.select().from(facilitators).where(eq(facilitators.network, net.name));
    const map = new Map<string, FacilitatorInfo>(known.map((f) => [f.address, { name: f.name, protocol: f.protocol as Protocol }]));
    for (const f of known) {
      const [saved] = await db.select().from(facilitatorCursors).where(eq(facilitatorCursors.address, f.address));
      let token = saved?.pagingToken;
      for (let page = 0; page < (opts.maxPages ?? 3); page++) {
        const ops = await source(f.address, token);
        const seen = new Set<string>();
        for (const op of ops) {
          if (op.type !== "invoke_host_function" || op.transaction_successful === false || seen.has(op.transaction_hash)) continue;
          const transfer = op.asset_balance_changes?.find((c) => c.type === "transfer");
          if (!transfer) continue;
          const hit = classify({ source: op.transaction?.source_account ?? op.source_account, feeSource: op.transaction?.fee_account }, map);
          if (!hit) continue;
          seen.add(op.transaction_hash);
          await db
            .insert(payments)
            .values({
              txHash: op.transaction_hash, network: net.name, protocol: hit.protocol, payer: transfer.from, payTo: transfer.to,
              token: tokenId(transfer, net.passphrase), amount: toBaseUnits(transfer.amount).toString(), route: "",
              facilitator: hit.facilitator, source: "detected", confirmed: true, createdAt: op.created_at,
            })
            .onConflictDoNothing();
        }
        if (ops.length === 0) break;
        token = ops[ops.length - 1].paging_token;
        await db
          .insert(facilitatorCursors)
          .values({ address: f.address, pagingToken: token })
          .onConflictDoUpdate({ target: facilitatorCursors.address, set: { pagingToken: token } });
        if (ops.length < PAGE) break;
      }
    }
    return await mark(false);
  } catch (err) {
    console.warn(`[indexer] ${net.name}: ${(err as Error).message}`);
    return await mark(true);
  }
}
