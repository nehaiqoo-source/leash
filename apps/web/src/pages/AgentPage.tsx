import { usePoll, NotFound, type AgentView } from "../api.ts";
import { BudgetBar } from "../components/BudgetBar.tsx";
import { PaymentLog } from "../components/PaymentLog.tsx";
import { RunAgentButton } from "../components/RunAgentButton.tsx";
import { Link } from "../router.tsx";
import { budgetSegments, human, short, tokenSymbol } from "../format.ts";

export function AgentPage({ address, canRun = false }: { address: string; canRun?: boolean }) {
  const { data, error } = usePoll<AgentView>(`/agents/${encodeURIComponent(address)}`);
  if (error instanceof NotFound) {
    return <Missing what="agent" address={address} hint="Agents appear here once their owner adds them. You can create one under My wallet." />;
  }
  if (error && !data) return <p className="notice">{error.message} Retrying every 2 seconds.</p>;
  if (!data) return <p className="loading">Loading the agent…</p>;

  const token = tokenSymbol(data.agent.token);
  const b = data.budget;

  return (
    <article className="page agent">
      <header className="page-head">
        <h1>
          Agent <span className="addr" title={address}>{short(address, 6, 4)}</span>
        </h1>
        <p className="lede">
          {b ? (
            <>
              Can spend {human(b.limit)} {token} a day. The limit lives in the wallet contract, so the chain refuses anything past it, even if this agent's key leaks.
            </>
          ) : (
            <>Budget unavailable: {data.budgetError ?? "the chain did not answer"}.</>
          )}
        </p>
      </header>

      <BudgetPanel data={data} />

      {canRun && (
        <section className="panel" aria-label="Try it">
          <RunAgentButton network={data.agent.network} />
          <p className="own">This demo wallet is shared by every visitor. <Link to="/wallet">Create your own wallet</Link> to set a limit, connect Claude and attack it with the agent's own key.</p>
        </section>
      )}

      <AttemptsPanel data={data} />
    </article>
  );
}

export function BudgetPanel({ data }: { data: AgentView }) {
  const token = tokenSymbol(data.agent.token);
  const b = data.budget;
  if (!b) return null;
  const windowStart = Date.now() - 24 * 3600 * 1000;
  const today = data.attempts.filter((a) => new Date(a.createdAt).getTime() >= windowStart);
  const paidNewestFirst = today.filter((a) => a.outcome === "paid").map((a) => BigInt(a.amount));
  const lastBlock = data.attempts.find((a) => a.outcome !== "failed");
  const blocked = lastBlock && lastBlock.outcome.startsWith("blocked") ? BigInt(lastBlock.amount) : undefined;
  const counts = { paid: today.filter((a) => a.outcome === "paid").length, blocked: today.filter((a) => a.outcome.startsWith("blocked")).length };

  return (
    <section className="panel" aria-labelledby="budget-h">
      <h2 id="budget-h">Today's budget</h2>
      <BudgetBar limit={BigInt(b.limit)} spent={BigInt(b.spent)} token={token} segments={budgetSegments(paidNewestFirst, BigInt(b.spent))} blocked={blocked} />
      <p className="budget-note">
        {human(b.remaining)} {token} left. {counts.paid} paid and {counts.blocked} blocked in the last 24 hours. Resets on a rolling {b.periodLedgers.toLocaleString()}-ledger window (about a day).
      </p>
    </section>
  );
}

export function AttemptsPanel({ data }: { data: AgentView }) {
  return (
    <section className="panel" aria-labelledby="log-h">
      <h2 id="log-h">What it tried to buy</h2>
      <PaymentLog attempts={data.attempts} />
    </section>
  );
}

export function Missing({ what, address, hint }: { what: string; address: string; hint: string }) {
  return (
    <article className="page">
      <h1>No {what} at {short(address, 6, 4)}</h1>
      <p className="lede">{hint}</p>
    </article>
  );
}
