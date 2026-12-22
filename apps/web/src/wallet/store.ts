// The visitor's wallet keys, kept in this browser only. Nothing here is ever sent to the Leash API.
export interface SavedWallet {
  v: 1;
  network: "testnet";
  /** Full control of the wallet: used only on this page to add, change or remove the agent. */
  ownerSecret: string;
  /** Pays network fees; filled by Friendbot. */
  funderSecret: string;
  limit: string;
  address?: string;
  agentSecret?: string;
  ruleId?: number;
  /** true once the wallet is funded and its agent has made its first (warm-up) transaction. */
  ready: boolean;
  /** Replaced agent rules that still have to be removed from the chain. */
  staleRules: number[];
}

const KEY = "leash.wallet";
const SECRET = /^S[A-Z2-7]{55}$/;

function valid(x: unknown): x is SavedWallet {
  const w = x as SavedWallet | null;
  return (
    !!w && typeof w === "object" && w.v === 1 && w.network === "testnet" &&
    SECRET.test(w.ownerSecret) && SECRET.test(w.funderSecret) && typeof w.limit === "string" && typeof w.ready === "boolean" &&
    (w.address === undefined || /^C[A-Z2-7]{55}$/.test(w.address)) &&
    (w.agentSecret === undefined || SECRET.test(w.agentSecret)) &&
    (w.ruleId === undefined || Number.isInteger(w.ruleId)) &&
    Array.isArray(w.staleRules) && w.staleRules.every(Number.isInteger)
  );
}

export function parseBackup(text: string): SavedWallet | undefined {
  try {
    const w = JSON.parse(text) as unknown;
    return valid(w) ? w : undefined;
  } catch {
    return undefined;
  }
}

export function loadWallet(): SavedWallet | undefined {
  try {
    return parseBackup(localStorage.getItem(KEY) ?? "");
  } catch {
    return undefined; // storage blocked
  }
}
export const saveWallet = (w: SavedWallet): void => localStorage.setItem(KEY, JSON.stringify(w));
export const clearWallet = (): void => localStorage.removeItem(KEY);
