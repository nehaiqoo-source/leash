import { fromBaseUnits } from "@leash/shared/amounts";

const SYMBOLS: Record<string, string> = {
  CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC: "XLM", // testnet XLM SAC
  CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA: "USDC", // testnet USDC SAC
  CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA: "XLM", // mainnet XLM SAC
  CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75: "USDC", // mainnet USDC SAC
};

export const tokenSymbol = (id: string): string => SYMBOLS[id] ?? short(id);
/** Base units (string from the API, or bigint) → "2.5". */
export const human = (units: string | bigint): string => fromBaseUnits(BigInt(units));
export const short = (s: string, head = 4, tail = 4): string => (s.length <= head + tail + 1 ? s : `${s.slice(0, head)}…${s.slice(-tail)}`);
export const explorerTx = (hash: string, network: string): string =>
  `https://stellar.expert/explorer/${network === "mainnet" ? "public" : "testnet"}/tx/${hash}`;
export const percent = (part: bigint, whole: bigint): number => (whole === 0n ? 0 : Number((part * 100n) / whole));
export const clock = (iso: string): string => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
/** "http://host/weather?city=Delhi" → "/weather". */
export const routeOf = (url: string): string => {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
};

/**
 * Segments for the budget bar: the newest paid amounts (given newest first) that fit inside `spent`, oldest first.
 * Whatever `spent` they don't explain (warm-up stroops, payments by older rules of the same wallet) is one extra
 * segment at the start.
 */
export function budgetSegments(paidNewestFirst: bigint[], spent: bigint): bigint[] {
  const used: bigint[] = [];
  let left = spent;
  for (const amt of paidNewestFirst) {
    if (amt > left) break;
    used.push(amt);
    left -= amt;
  }
  if (left > 0n) used.push(left);
  return used.reverse();
}
