import { usePoll, type Facilitator } from "../api.ts";

export function HowWeDetect() {
  const { data, error } = usePoll<{ facilitators: Facilitator[] }>("/facilitators", 60_000);
  return (
    <article className="page how">
      <header className="page-head">
        <h1>How we detect payments</h1>
        <p className="lede">
          An x402 payment on Stellar is a token transfer that a facilitator submits for the buyer. So every few seconds Leash reads the transactions sent by
          known facilitator accounts and counts each successful token transfer in them as one payment.
        </p>
      </header>
      <section className="panel prose">
        <h2>What this means for the numbers</h2>
        <ul>
          <li>Payments made through a facilitator that is not in the list below are not counted. The totals are a floor, not the whole market.</li>
          <li>MPP payments are counted when a Leash seller reports them. Without a sponsor account to watch, other MPP payments are not detected.</li>
          <li>Amounts in different tokens are never added together.</li>
          <li>
            The list is a data file in the repo (<code>data/facilitators.json</code>). Adding an account is a pull request, not a code change.
          </li>
        </ul>
      </section>
      <section className="panel" aria-labelledby="known-h">
        <h2 id="known-h">Known accounts</h2>
        {error && !data && <p className="notice">{error.message}</p>}
        {data && (
          <table className="known">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Protocol</th>
                <th scope="col">Network</th>
                <th scope="col">Account</th>
              </tr>
            </thead>
            <tbody>
              {data.facilitators.map((f) => (
                <tr key={`${f.network}-${f.address}`}>
                  <td>{f.name}</td>
                  <td>{f.protocol === "mpp" ? "MPP" : "x402"}</td>
                  <td>{f.network}</td>
                  <td className="addr">{f.address}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </article>
  );
}
