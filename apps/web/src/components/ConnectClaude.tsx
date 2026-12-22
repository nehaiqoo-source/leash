import { useState } from "react";
import { claudeSetup } from "../wallet/connect.ts";

function Command({ label, shown, copied }: { label: string; shown: string; copied: string }) {
  const [state, setState] = useState<"" | "Copied" | "Copy failed">("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(copied);
      setState("Copied");
    } catch {
      setState("Copy failed");
    }
    setTimeout(() => setState(""), 2000);
  };
  return (
    <div className="command">
      <pre tabIndex={0} aria-label={label}><code>{shown}</code></pre>
      <button type="button" className="quiet-btn" onClick={copy} aria-label={`Copy: ${label}`}>{state || "Copy"}</button>
      <span className="visually-hidden" role="status">{state}</span>
    </div>
  );
}

/** How to hand this wallet's agent to Claude. The MCP server runs on the visitor's computer, so the key stays there. */
export function ConnectClaude({ wallet }: { wallet: { address: string; agentSecret: string; ruleId: number } }) {
  const full = claudeSetup(wallet, location.origin);
  const shown = claudeSetup(wallet, location.origin, { hideKey: true });
  return (
    <>
      <p className="panel-lede">Claude gets the agent's key, so it can pay for APIs up to the daily limit. It never gets your owner key. You need Node 22 or newer.</p>
      <ol className="steps">
        <li>
          <h3>Download the connector</h3>
          <Command label="Download command" shown={shown.download} copied={full.download} />
        </li>
        <li>
          <h3>Add it to Claude Code</h3>
          <Command label="Claude Code command" shown={shown.add} copied={full.add} />
          <p className="muted">Your agent key is hidden here and included when you copy.</p>
        </li>
        <li>
          <h3>Ask Claude</h3>
          <p>Start a new session and say: “Use leash to get the weather in Delhi and tell me what budget is left.”</p>
        </li>
      </ol>
      <details>
        <summary>Using Claude Desktop instead</summary>
        <p>Do step 1, then add this to <code>claude_desktop_config.json</code> with the real path of the file and restart Claude Desktop.</p>
        <Command label="Claude Desktop config" shown={shown.desktop} copied={full.desktop} />
      </details>
    </>
  );
}
