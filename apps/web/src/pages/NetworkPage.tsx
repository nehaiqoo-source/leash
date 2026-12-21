import { usePoll, type NetworkStats } from "../api.ts";
import { clock, human, tokenSymbol } from "../format.ts";
import { Link } from "../router.tsx";

/** Network view polls every 15 s: the API indexes at most that often anyway. */
export function NetworkPage({ network }: { network: string }) {
  const { data, error } = usePoll<NetworkStats>(`/network/stats?network=${encodeURIComponent(network)}`, 15_000);
  if (error && !data) return <p className="notice">{error.message} Retrying in 15 seconds.</p>;
  if (!data) return <p className="loading">Counting payments on {network}…</p>;

  const maxDay = Math.max(1, ...data.byDay.map((d) => d.count));
  const maxFac = Math.max(1, ...data.byFacilitator.map((f) => f.count));
  return (
    <article className="page network">
      <header className="page-head">
        <h1>x402 and MPP payments on Stellar {network}</h1>
        <p className="lede">
          Detected via {data.knownAccounts} known accounts, plus payments reported by Leash sellers. Updated {clock(data.polledAt)}.{" "}
          <Link to="/network/how">How we detect payments</Link>
        </p>
        {data.stale && <p className="stale">Stale: the last update failed, so these are the numbers from the last successful one.</p>}
      </header>

      <dl className="stats">
        <div>
          <dt>Payments</dt>
          <dd>{data.totals.count.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Paying wallets</dt>
          <dd>{data.totals.payers.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Sellers paid</dt>
          <dd>{data.totals.sellers.toLocaleString()}</dd>
        </div>
      </dl>

      <div className="grid">
        <section className="panel" aria-labelledby="vol-h">
          <h2 id="vol-h">Volume by token</h2>
          {data.volume.length === 0 ? (
            <p className="empty">No payments detected yet.</p>
          ) : (
            <ul className="volume">
              {data.volume.map((v) => (
                <li key={v.token}>
                  <span className="vol-amt">{`${human(v.amount)} ${tokenSymbol(v.token)}`}</span>
                  <span className="muted">{v.count.toLocaleString()} {v.count === 1 ? "payment" : "payments"}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel" aria-labelledby="fac-h">
          <h2 id="fac-h">By facilitator</h2>
          {data.byFacilitator.length === 0 ? (
            <p className="empty">No payments detected yet.</p>
          ) : (
            <ul className="bars">
              {data.byFacilitator.map((f) => (
                <li key={`${f.facilitator}-${f.protocol}`}>
                  <span className="bar-label">
                    {f.name} <span className="muted">{f.protocol === "mpp" ? "MPP" : "x402"}</span>
                  </span>
                  <span className="bar" style={{ width: `${Math.max((f.count / maxFac) * 100, 2)}%` }} />
                  <span className="bar-n">{f.count.toLocaleString()}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="panel" aria-labelledby="day-h">
        <h2 id="day-h">Payments per day, last 14 days</h2>
        {data.byDay.length === 0 ? (
          <p className="empty">No payments in the last 14 days.</p>
        ) : (
          <ul className="days">
            {data.byDay.map((d) => (
              <li key={d.day}>
                <span className="day">{d.day}</span>
                <span className="day-bar" style={{ width: `${Math.max((d.count / maxDay) * 100, 2)}%` }} />
                <span className="day-amt">{d.count.toLocaleString()}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </article>
  );
}
