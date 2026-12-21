import { getNetwork, resolveToken, toBaseUnits, type NetworkName } from "@leash/shared";
import type { Db } from "../db/client.ts";
import { agents } from "../db/schema.ts";

/**
 * The live demo seller's paid route, from configuration: LIVE_URL, else Vercel's production domain. Never built from
 * request headers, because the agent pays whatever server answers this URL with a 402.
 */
export function liveSellerUrl(env: Record<string, string | undefined>): string | undefined {
  const base = env.LIVE_URL || (env.VERCEL_PROJECT_PRODUCTION_URL && `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`);
  return base ? `${base.replace(/\/+$/, "")}/api/seller/weather` : undefined;
}

/** Lists the live demo agent on the dashboard, keeping its token, rule and limit in step with the configuration. */
export async function upsertLiveAgent(
  db: Db,
  o: { address: string; network: NetworkName; token: string; ruleId: number; dailyLimit: string },
): Promise<void> {
  const token = resolveToken(getNetwork(o.network), o.token).contractId;
  const limit = toBaseUnits(o.dailyLimit).toString();
  await db
    .insert(agents)
    .values({ address: o.address, network: o.network, token, ruleId: o.ruleId, limit, label: "Live demo agent" })
    .onConflictDoUpdate({ target: agents.address, set: { network: o.network, token, ruleId: o.ruleId, limit } });
}
