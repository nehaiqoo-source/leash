import { eq } from "drizzle-orm";
import { rpc } from "@stellar/stellar-sdk";
import type { NetworkConfig } from "@leash/shared";
import type { Db } from "./db/client.ts";
import { payments } from "./db/schema.ts";

export type GetTx = (hash: string) => Promise<{ status: string }>;

const GIVE_UP_MS = 10 * 60_000;

/**
 * Checks unconfirmed payments on chain: SUCCESS → confirmed; FAILED → deleted; NOT_FOUND for more
 * than 10 minutes → deleted (a reporter claimed a tx that never landed). Returns rows changed.
 */
export async function confirmPending(db: Db, net: NetworkConfig, getTx?: GetTx): Promise<number> {
  const lookup: GetTx = getTx ?? ((h) => new rpc.Server(net.rpcUrl).getTransaction(h));
  const pending = await db.select().from(payments).where(eq(payments.confirmed, false));
  let changed = 0;
  for (const p of pending.filter((r) => r.network === net.name)) {
    let status: string;
    try {
      status = (await lookup(p.txHash)).status;
    } catch {
      continue; // RPC trouble: try again next time
    }
    if (status === "SUCCESS") {
      await db.update(payments).set({ confirmed: true }).where(eq(payments.txHash, p.txHash));
      changed++;
    } else if (status === "FAILED" || (status === "NOT_FOUND" && Date.now() - Date.parse(p.createdAt) > GIVE_UP_MS)) {
      await db.delete(payments).where(eq(payments.txHash, p.txHash));
      changed++;
    }
  }
  return changed;
}
