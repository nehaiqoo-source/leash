import { sql } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { DDL, schema } from "./schema.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = PgDatabase<any, typeof schema>;

/**
 * Neon (serverless HTTP) when DATABASE_URL is set, else PGlite in ./.pglite (or in memory for tests).
 * Tables are created on start.
 */
export async function createDb(o: { memory?: boolean; url?: string; dir?: string } = {}): Promise<Db> {
  const url = o.memory ? undefined : (o.url ?? process.env.DATABASE_URL);
  let db: Db;
  if (url) {
    const { neon } = await import("@neondatabase/serverless");
    const { drizzle } = await import("drizzle-orm/neon-http");
    db = drizzle(neon(url), { schema }) as unknown as Db;
  } else {
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    db = drizzle(new PGlite(o.memory ? undefined : (o.dir ?? "./.pglite")), { schema }) as unknown as Db;
  }
  for (const stmt of DDL) await db.execute(sql.raw(stmt));
  return db;
}
