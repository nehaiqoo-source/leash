import { useEffect, useState } from "react";
import type { Attempt } from "./components/PaymentLog.tsx";

export interface Config { network: string; networks?: string[]; runAgent?: boolean; demoAgent: string | null; demoSeller: string | null }
export interface AgentView {
  agent: { address: string; network: string; token: string; ruleId: number; limit: string; label: string };
  budget?: { token: string; limit: string; spent: string; remaining: string; periodLedgers: number };
  budgetError?: string;
  attempts: Attempt[];
}
export interface Payment {
  txHash: string; network: string; protocol: string; payer: string; payTo: string; token: string;
  amount: string; route: string; facilitator: string | null; createdAt: string; explorer: string;
}
export interface Sum { count: number; amount: string }
export interface SellerView {
  totals: Sum;
  byDay: (Sum & { day: string })[];
  byProtocol: Record<string, Sum>;
  topPayers: (Sum & { payer: string })[];
  payments: Payment[];
}

export class NotFound extends Error {}

export async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`/api${path}`);
  if (res.status === 404) throw new NotFound(path);
  if (!res.ok) throw new Error(`The API answered ${res.status} for ${path}.`);
  return (await res.json()) as T;
}

/** Fetches `path` now and every `everyMs` (the dashboard polls; no websockets). */
export function usePoll<T>(path: string | null, everyMs = 2000) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<Error>();
  useEffect(() => {
    if (!path) return;
    let live = true;
    setData(undefined);
    setError(undefined);
    const tick = () =>
      getJson<T>(path).then(
        (d) => live && (setData(d), setError(undefined)),
        (e: Error) => live && setError(e),
      );
    tick();
    const id = setInterval(tick, everyMs);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [path, everyMs]);
  return { data, error };
}

export interface NetworkStats {
  network: string;
  stale: boolean;
  polledAt: string;
  knownAccounts: number;
  totals: { count: number; payers: number; sellers: number };
  volume: { token: string; count: number; amount: string }[];
  byFacilitator: { facilitator: string | null; name: string; protocol: string; count: number }[];
  byDay: { day: string; count: number }[];
}
export interface Facilitator { address: string; network: string; name: string; protocol: string }
