import { usePoll, NotFound, type SellerView } from "../api.ts";
import { ProtocolSplit } from "../components/ProtocolSplit.tsx";
import { TxLink } from "../components/TxLink.tsx";
import { clock, human, percent, short, tokenSymbol } from "../format.ts";
import { Missing } from "./AgentPage.tsx";
import { Link } from "../router.tsx";

export function SellerPage({ address }: { address: string }) {
  const { data, error } = usePoll<SellerView>(`/sellers/${encodeURIComponent(address)}`);
  if (error instanceof NotFound) return <Missing what="seller" address={address} hint="Sellers appear once the seller kit reports a payment." />;
  if (error && !data) return <p className="notice">{error.message} Retrying every 2 seconds.</p>;
  if (!data) return <p className="loading">Loading the seller…</p>;

  const token = data.payments[0] ? tokenSymbol(data.payments[0].token) : "XLM";
  const maxDay = data.byDay.reduce((m, d) => (BigInt(d.amount) > m ? BigInt(d.amount) : m), 0n);

  return (
    <article className="page seller">
      <header className="page-head">
        <h1>
          Seller <span className="addr" title={address}>{short(address, 6, 4)}</span>
        </h1>
        <p className="lede">
          <span className="big">{human(data.totals.amount)} {token}</span> earned from {data.totals.count} confirmed {data.totals.count === 1 ? "payment" : "payments"}.
        </p>
      </header>

      <div className="grid">
        <section className="panel" aria-labelledby="split-h">
          <h2 id="split-h">How agents paid</h2>
          <ProtocolSplit byProtocol={data.byProtocol} token={token} />
        </section>

        <section className="panel" aria-labelledby="days-h">
          <h2 id="days-h">Revenue by day</h2>
          {data.byDay.length === 0 ? (
            <p className="empty">No revenue yet.</p>
          ) : (
            <ul className="days">
              {data.byDay.map((d) => (
                <li key={d.day}>
                  <span className="day">{d.day}</span>
                  <span className="day-bar" style={{ width: `${Math.max(percent(BigInt(d.amount), maxDay), 2)}%` }} />
                  <span className="day-amt">{human(d.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="panel" aria-labelledby="payers-h">
        <h2 id="payers-h">Top paying agents</h2>
        {data.topPayers.length === 0 ? (
          <p className="empty">No identified payers yet. MPP payments don't name the payer.</p>
        ) : (
          <ol className="payers">
            {data.topPayers.map((p) => (
              <li key={p.payer}>
                <Link to={`/agents/${p.payer}`} className="addr">{short(p.payer, 6, 4)}</Link>
                <span>{human(p.amount)} {token}</span>
                <span className="muted">{p.count} {p.count === 1 ? "call" : "calls"}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="panel" aria-labelledby="req-h">
        <h2 id="req-h">Paid requests</h2>
        {data.payments.length === 0 ? (
          <p className="empty">No paid requests yet.</p>
        ) : (
          <ol className="log">
            {data.payments.map((p) => (
              <li key={p.txHash} className="log-row is-paid">
                <time dateTime={p.createdAt}>{clock(p.createdAt)}</time>
                <span className="log-what">{human(p.amount)} {tokenSymbol(p.token)} over {p.protocol === "mpp" ? "MPP" : "x402"}</span>
                <span className="log-route">{p.route}</span>
                <span className="log-tx"><TxLink hash={p.txHash} network={p.network} /></span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </article>
  );
}
