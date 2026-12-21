import { existsSync, readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { facilitators } from "../db/schema.ts";
import published from "../../../../data/facilitators.json" with { type: "json" };

export interface FacilitatorRow {
  address: string;
  network: string;
  name: string;
  protocol: string;
}

/** The committed list (bundled, so it ships to Vercel). */
export const PUBLISHED: FacilitatorRow[] = published.facilitators;

/** Facilitators setup wrote for this machine (data/facilitators.local.json), if any. */
export function readLocalFacilitators(path = "data/facilitators.local.json"): FacilitatorRow[] {
  if (!existsSync(path)) return [];
  try {
    return (JSON.parse(readFileSync(path, "utf8")) as { facilitators: FacilitatorRow[] }).facilitators ?? [];
  } catch {
    return [];
  }
}

/** Upserts the given accounts into the facilitators table (the list is data, not code). */
export async function seedFacilitators(db: Db, rows: FacilitatorRow[]): Promise<void> {
  if (rows.length === 0) return;
  await db
    .insert(facilitators)
    .values(rows.map(({ address, network, name, protocol }) => ({ address, network, name, protocol })))
    .onConflictDoUpdate({ target: facilitators.address, set: { name: sql`excluded.name`, protocol: sql`excluded.protocol`, network: sql`excluded.network` } });
}
