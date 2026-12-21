import { human, percent } from "../format.ts";

interface Props {
  limit: bigint;
  spent: bigint;
  token: string;
  /** Amounts paid inside the current window, oldest first; drawn as segments of the leash. */
  segments?: bigint[];
  /** The amount of the latest blocked attempt, drawn past the end of the limit. */
  blocked?: bigint;
}

/** The budget as a leash: paid segments fill it, a blocked attempt hangs off the end where the chain cut it. */
export function BudgetBar({ limit, spent, token, segments, blocked }: Props) {
  const used = Math.min(percent(spent, limit), 100);
  const parts = segments && segments.length ? segments : spent > 0n ? [spent] : [];
  const over = blocked && limit > 0n ? Math.min(percent(blocked, limit), 40) : 0;
  return (
    <div className="budget">
      <div className="budget-figures">
        <span className="budget-spent">
          {human(spent)} / {human(limit)} {token}
        </span>
        <span className="budget-pct">{used}%</span>
      </div>
      <div className="leash" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={used} aria-label={`${used}% of today's budget used`}>
        <div className="leash-track">
          {parts.map((p, i) => (
            <span key={i} className="leash-seg" style={{ width: `${Math.min(percent(p, limit), 100)}%` }} />
          ))}
        </div>
        {over > 0 && <span className="leash-over" style={{ width: `${over}%` }} title={`${human(blocked!)} ${token} refused by the chain`} />}
      </div>
    </div>
  );
}
