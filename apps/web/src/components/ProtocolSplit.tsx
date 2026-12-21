import { human, percent } from "../format.ts";

type Split = Record<string, { count: number; amount: string }>;
const NAMES: Record<string, string> = { x402: "x402", mpp: "MPP" };

export function ProtocolSplit({ byProtocol, token }: { byProtocol: Split; token: string }) {
  const entries = Object.entries(byProtocol).sort((a, b) => (BigInt(b[1].amount) > BigInt(a[1].amount) ? 1 : -1));
  const total = entries.reduce((s, [, v]) => s + BigInt(v.amount), 0n);
  if (total === 0n) return <p className="empty">No revenue yet.</p>;
  return (
    <div className="split">
      <div className="split-bar" aria-hidden="true">
        {entries.map(([p, v]) => (
          <span key={p} className={`split-seg is-${p}`} style={{ width: `${percent(BigInt(v.amount), total)}%` }} />
        ))}
      </div>
      <ul className="split-legend">
        {entries.map(([p, v]) => (
          <li key={p} className={`is-${p}`}>
            <span className="split-name">{`${NAMES[p] ?? p} ${percent(BigInt(v.amount), total)}%`}</span>
            <span className="split-detail">
              {human(v.amount)} {token} from {v.count} {v.count === 1 ? "payment" : "payments"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
