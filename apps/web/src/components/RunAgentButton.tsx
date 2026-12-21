import { useState } from "react";
import { TxLink } from "./TxLink.tsx";

interface RunResult {
  outcome: "paid" | "free" | "blocked_sdk" | "blocked_chain" | "failed";
  txHash?: string;
  message: string;
}

/** Live site only: asks the shared demo agent to buy one weather report. The log below updates by polling. */
export function RunAgentButton({ network }: { network: string }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RunResult>();

  const run = async () => {
    setBusy(true);
    setResult(undefined);
    try {
      const res = await fetch("/api/run-agent", { method: "POST" });
      setResult((await res.json()) as RunResult);
    } catch {
      setResult({ outcome: "failed", message: "Could not reach the API. Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="run">
      <button type="button" className="run-btn" onClick={run} disabled={busy}>
        {busy ? "Paying…" : "Run the agent"}
      </button>
      <p className="run-help">The agent buys one weather report for 1 XLM on testnet. Anyone can press it; nobody can spend past the daily limit.</p>
      <p className={`run-result is-${result?.outcome ?? "idle"}`} role="status" aria-live="polite">
        {result && (
          <>
            {result.message} {result.txHash && <TxLink hash={result.txHash} network={network} />}
          </>
        )}
      </p>
    </div>
  );
}
