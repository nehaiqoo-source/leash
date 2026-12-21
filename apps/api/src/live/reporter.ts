import type { Reporter } from "@leash/shared";
import type { Db } from "../db/client.ts";
import { storeAttempt, storePayment } from "../routes/writes.ts";

/** A Reporter that writes straight to the database: for the seller and agent running inside the API's own process. */
export function dbReporter(db: Db): Reporter {
  const safe = (what: string, p: Promise<void>) => p.catch((err: Error) => console.warn(`[live] could not store ${what}: ${err.message}`));
  return {
    payment: (p) => safe("payment", storePayment(db, p)),
    attempt: (a) => safe("attempt", storeAttempt(db, a)),
  };
}
