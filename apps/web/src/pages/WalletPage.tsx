import { useState, type ChangeEvent, type FormEvent } from "react";
import { NotFound, usePoll, type AgentView } from "../api.ts";
import { ConnectClaude } from "../components/ConnectClaude.tsx";
import { TxLink } from "../components/TxLink.tsx";
import { short } from "../format.ts";
import { limitError } from "../wallet/connect.ts";
import { clearWallet, loadWallet, parseBackup, saveWallet, type SavedWallet } from "../wallet/store.ts";
import type { BuyResult } from "../wallet/actions.ts";
import { AttemptsPanel, BudgetPanel } from "./AgentPage.tsx";

const load = () => import("../wallet/actions.ts");
const STEPS = ["Get free test XLM", "Deploy your wallet contract", "Give the agent its daily limit", "Put 500 test XLM in the wallet", "Make the agent's first transaction"];
const text = (err: unknown) => (err as Error).message || String(err);

export function WalletPage() {
  const [wallet, setWallet] = useState<SavedWallet | undefined>(loadWallet);
  return wallet?.ready ? <Manage wallet={wallet} onChange={setWallet} /> : <Create saved={wallet} onDone={setWallet} />;
}

function Create({ saved, onDone }: { saved?: SavedWallet; onDone: (w: SavedWallet) => void }) {
  const [limit, setLimit] = useState(saved?.limit ?? "2.5");
  const [step, setStep] = useState<number>();
  const [error, setError] = useState<string>();
  const [started, setStarted] = useState(!!saved);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const bad = limitError(limit);
    setError(bad);
    if (bad) return;
    setStep(0);
    try {
      onDone(await (await load()).createWallet(loadWallet(), limit.trim(), setStep));
    } catch (err) {
      setStarted(!!loadWallet());
      setError(`That did not finish: ${text(err)} Nothing is lost; press the button to continue.`);
      setStep(undefined);
    }
  };
  const restore = async (e: ChangeEvent<HTMLInputElement>) => {
    const w = parseBackup((await e.target.files?.[0]?.text()) ?? "");
    if (!w) return setError("That file is not a Leash wallet backup.");
    saveWallet(w);
    onDone(w);
  };

  const busy = step !== undefined;
  return (
    <article className="page">
      <header className="page-head">
        <h1>Give an AI agent its own wallet</h1>
        <p className="lede">Choose what it may spend in a day. The limit is enforced by the wallet contract on Stellar testnet, so the agent cannot get past it. No sign-up, no real money.</p>
      </header>
      <section className="panel" aria-label="Create a wallet">
        <form className="limit-form" onSubmit={submit} noValidate>
          <label htmlFor="limit">Daily limit (XLM)</label>
          <input id="limit" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} disabled={busy || saved?.ruleId !== undefined} autoComplete="off" aria-describedby={error ? "create-error" : undefined} />
          <button type="submit" className="run-btn" disabled={busy}>{busy ? "Creating…" : started ? "Continue" : "Create wallet"}</button>
        </form>
        {error && <p id="create-error" className="notice" role="alert">{error}</p>}
        {busy && (
          <ol className="progress" aria-live="polite">
            {STEPS.map((s, i) => (
              <li key={s} className={i < step ? "is-done" : i === step ? "is-now" : ""} aria-current={i === step ? "step" : undefined}>{s}</li>
            ))}
          </ol>
        )}
        <p className="muted small">{busy ? "This takes about 40 seconds. Keep this tab open." : saved ? "Setting up this wallet did not finish. Continue picks up where it stopped." : "Your keys are made in this browser and stay in it. We never receive them."}</p>
      </section>
      <label className="restore">
        Have a backup file? <input type="file" accept="application/json,.json" onChange={restore} disabled={busy} />
      </label>
    </article>
  );
}

function Manage({ wallet, onChange }: { wallet: SavedWallet; onChange: (w: SavedWallet | undefined) => void }) {
  const { data, error } = usePoll<AgentView>(`/agents/${wallet.address}`);
  const [busy, setBusy] = useState<string>();
  const [result, setResult] = useState<BuyResult>();
  const [limit, setLimit] = useState(wallet.limit);
  const [problem, setProblem] = useState<string>();
  const [deleting, setDeleting] = useState(false);
  const active = !!wallet.agentSecret && wallet.ruleId !== undefined;

  const act = async (name: "buyWeather" | "overspend") => {
    setBusy(name);
    setResult(undefined);
    try {
      setResult(await (await load())[name](wallet));
    } catch (err) {
      setResult({ outcome: "failed", message: text(err) });
    } finally {
      setBusy(undefined);
    }
  };
  const change = async (name: string, run: () => Promise<SavedWallet>) => {
    setBusy(name);
    setProblem(undefined);
    try {
      onChange(await run());
      setResult(undefined);
    } catch (err) {
      setProblem(`That did not finish: ${text(err)}`);
      onChange(loadWallet()); // steps that did finish were saved
    } finally {
      setBusy(undefined);
    }
  };
  const submitLimit = (e: FormEvent) => {
    e.preventDefault();
    const bad = limitError(limit);
    setProblem(bad);
    if (!bad) void change("limit", async () => (await load()).changeLimit(wallet, limit.trim()));
  };
  const backup = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(wallet, null, 2)], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `leash-wallet-${wallet.address!.slice(0, 6)}.json` });
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <article className="page agent">
      <header className="page-head">
        <h1>My wallet <a className="addr" href={`https://stellar.expert/explorer/testnet/contract/${wallet.address}`} target="_blank" rel="noreferrer" title={wallet.address}>{short(wallet.address!, 6, 4)}</a></h1>
        <p className="lede">{active ? <>Your agent can spend {wallet.limit} XLM a day. You hold the owner key, in this browser.</> : <>No agent can spend from this wallet. Set a daily limit below to add one.</>}</p>
      </header>

      {active && data && <BudgetPanel data={data} />}
      {active && error && !data && !(error instanceof NotFound) && <p className="notice">{error.message} Retrying every 2 seconds.</p>}

      {active && (
        <section className="panel" aria-labelledby="try-h">
          <h2 id="try-h">Try your agent</h2>
          <div className="actions">
            <button type="button" className="run-btn" disabled={!!busy} onClick={() => act("buyWeather")}>{busy === "buyWeather" ? "Paying…" : "Buy a weather report"}</button>
            <button type="button" className="quiet-btn" disabled={!!busy} onClick={() => act("overspend")}>{busy === "overspend" ? "Trying…" : "Try to overspend"}</button>
          </div>
          <p className="muted small">A report costs 1 XLM, paid over x402. “Try to overspend” makes the agent sign for more than its daily limit with every check of ours skipped, so only the wallet contract is left to stop it.</p>
          <p className={`run-result is-${result?.outcome ?? "idle"}`} role="status" aria-live="polite">{result && <>{result.message} {result.txHash && <TxLink hash={result.txHash} network="testnet" />}</>}</p>
        </section>
      )}

      {active && (
        <section className="panel" aria-labelledby="claude-h">
          <h2 id="claude-h">Connect Claude</h2>
          <ConnectClaude wallet={{ address: wallet.address!, agentSecret: wallet.agentSecret!, ruleId: wallet.ruleId! }} />
        </section>
      )}

      {data && <AttemptsPanel data={data} />}

      <section className="panel" aria-labelledby="control-h">
        <h2 id="control-h">Owner controls</h2>
        <form className="limit-form" onSubmit={submitLimit} noValidate>
          <label htmlFor="new-limit">New daily limit (XLM)</label>
          <input id="new-limit" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} disabled={!!busy} autoComplete="off" />
          <button type="submit" className="quiet-btn" disabled={!!busy}>{busy === "limit" ? "Setting limit…" : "Set limit"}</button>
        </form>
        <p className="muted small">This makes a new agent key with a fresh budget and switches the old key off. If Claude is connected, connect it again.</p>
        {(active || wallet.staleRules.length > 0) && (
          <div className="control">
            <button type="button" className="danger-btn" disabled={!!busy} onClick={() => change("revoke", async () => (await load()).revokeAgent(wallet))}>{busy === "revoke" ? "Switching off…" : "Switch the agent off"}</button>
            <span className="muted">Removes its rule from the chain. A copied key stops working too.</span>
          </div>
        )}
        {problem && <p className="notice" role="alert">{problem}</p>}
        <div className="control">
          <button type="button" className="quiet-btn" onClick={backup}>Download backup</button>
          {deleting ? (
            <>
              <button type="button" className="danger-btn" onClick={() => (clearWallet(), onChange(undefined))}>Yes, delete it</button>
              <button type="button" className="quiet-btn" onClick={() => setDeleting(false)}>Keep it</button>
              <span className="muted">Without a backup you lose control of this wallet.</span>
            </>
          ) : (
            <button type="button" className="quiet-btn" disabled={!!busy} onClick={() => setDeleting(true)}>Delete from this browser</button>
          )}
        </div>
      </section>
    </article>
  );
}
