import { clock, human, routeOf, tokenSymbol } from "../format.ts";
import { TxLink } from "./TxLink.tsx";

export interface Attempt {
  id: number;
  agent: string;
  network: string;
  url: string;
  amount: string;
  token: string;
  outcome: "paid" | "blocked_sdk" | "blocked_chain" | "failed";
  txHash: string | null;
  reason: string | null;
  createdAt: string;
}

const LABEL: Record<Attempt["outcome"], (amt: string) => string> = {
  paid: (a) => `paid ${a}`,
  blocked_chain: (a) => `BLOCKED ${a} (over budget, by chain)`,
  blocked_sdk: (a) => `BLOCKED ${a} (over budget)`,
  failed: (a) => `failed ${a}`,
};

export function PaymentLog({ attempts }: { attempts: Attempt[] }) {
  if (attempts.length === 0) {
    return <p className="empty">No payments yet. Run <code>npm run demo</code> or ask Claude to fetch the weather.</p>;
  }
  return (
    <ol className="log">
      {attempts.map((a) => (
        <li key={a.id} className={`log-row is-${a.outcome}`}>
          <time dateTime={a.createdAt}>{clock(a.createdAt)}</time>
          <span className="log-what">{LABEL[a.outcome](`${human(a.amount)} ${tokenSymbol(a.token)}`)}</span>
          <span className="log-route">{routeOf(a.url)}</span>
          <span className="log-tx">{a.txHash ? <TxLink hash={a.txHash} network={a.network} /> : a.reason ? <span className="log-reason" title={a.reason}>{a.reason}</span> : null}</span>
        </li>
      ))}
    </ol>
  );
}
