import type { AttemptRecord, PaymentRecord } from "./types.ts";

/** Where the seller kit and agent SDK send what happened. Reporting must never break a payment. */
export interface Reporter {
  payment(p: PaymentRecord): Promise<void>;
  attempt(a: AttemptRecord): Promise<void>;
}

export const noopReporter: Reporter = {
  payment: async () => {},
  attempt: async () => {},
};

export function httpReporter(apiUrl: string, writeToken: string): Reporter {
  const post = async (path: string, body: unknown) => {
    try {
      const res = await fetch(`${apiUrl.replace(/\/$/, "")}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${writeToken}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) console.warn(`[leash] report ${path} failed: HTTP ${res.status}`);
    } catch (err) {
      console.warn(`[leash] report ${path} failed: ${(err as Error).message}`);
    }
  };
  return {
    payment: (p) => post("/payments", p),
    attempt: (a) => post("/attempts", a),
  };
}
