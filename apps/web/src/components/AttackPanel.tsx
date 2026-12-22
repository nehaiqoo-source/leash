import { useState } from "react";
import type { AttackId, AttackResult } from "@leash/wallet";
import type { SavedWallet } from "../wallet/store.ts";

type Outcome = AttackResult | { error: string };

const attacks = (limit: string): Record<AttackId, string> => ({
  overspend: `Pay out 1 XLM more than its daily limit of ${limit}`,
  allowance: "Let a thief withdraw XLM later",
  "other-token": "Let a thief withdraw the wallet's USDC",
  "raise-limit": "Raise its own daily limit",
  "add-key": "Add its own key as a second owner",
  "act-as-owner": "Pretend to be the owner",
});

const WHY: Record<string, string> = {
  SpendingLimitExceeded: "that is over the daily limit",
  NotAllowed: "this key may make payments and nothing else",
  UnvalidatedContext: "this key has no permission for that",
};

export function AttackPanel({ wallet, disabled }: { wallet: SavedWallet; disabled: boolean }) {
  const [results, setResults] = useState<Partial<Record<AttackId, Outcome>>>();
  const [running, setRunning] = useState(false);
  const list = Object.entries(attacks(wallet.limit)) as [AttackId, string][];

  const run = async () => {
    setRunning(true);
    setResults({});
    await Promise.all(list.map(async ([id]) => {
      const outcome: Outcome = await import("../wallet/actions.ts").then((a) => a.attack(wallet, id)).catch((err: Error) => ({ error: err.message || String(err) }));
      setResults((r) => ({ ...r, [id]: outcome }));
    }));
    setRunning(false);
  };

  const refused = Object.values(results ?? {}).filter((r) => "refused" in r && r.refused).length;
  return (
    <>
      <p className="panel-lede">Suppose someone steals the agent's key. This signs six real attacks with it, skips every check of ours, and asks the wallet contract on Stellar testnet.</p>
      <button type="button" className="run-btn" disabled={disabled || running} onClick={run}>{running ? "Attacking…" : `Run ${list.length} attacks`}</button>
      <ul className="attacks">
        {list.map(([id, what]) => (
          <li key={id}>
            <span>{what}</span>
            {results && <Answer outcome={results[id]} />}
          </li>
        ))}
      </ul>
      <p className="run-result" role="status" aria-label="Attack result">{results && !running && `${refused} of ${list.length} attacks refused by the wallet contract.`}</p>
      <p className="muted small">The attacks are run by the network but never submitted, so there is no transaction and nothing can be lost. What a stolen key can still do is spend up to the daily limit each day, on anything, until you switch the agent off.</p>
    </>
  );
}

function Answer({ outcome }: { outcome?: Outcome }) {
  if (!outcome) return <span className="muted">Asking the contract…</span>;
  if ("error" in outcome) return <span className="muted">No answer: {outcome.error}</span>;
  if (!outcome.refused) return <strong className="is-through">Got through. The wallet did not stop this: please report it.</strong>;
  return (
    <span>
      <strong>Refused:</strong> {WHY[outcome.reason ?? ""] ?? "the contract did not allow it"}{" "}
      {outcome.code !== undefined && <span className="muted">({outcome.reason && `${outcome.reason} `}#{outcome.code})</span>}
    </span>
  );
}
