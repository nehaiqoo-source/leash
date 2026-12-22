import { toBaseUnits } from "@leash/shared/amounts";

export const MAX_LIMIT = "100";

/** Why a daily limit cannot be used, or undefined when it can. */
export function limitError(limit: string): string | undefined {
  const message = `The daily limit must be more than 0 and at most ${MAX_LIMIT} XLM, for example 2.5.`;
  if (!/^\d+(\.\d{1,7})?$/.test(limit.trim())) return message;
  const units = toBaseUnits(limit.trim());
  return units > 0n && units <= toBaseUnits(MAX_LIMIT) ? undefined : message;
}

/** What to run to give Claude this agent. Only the agent key goes in: it can spend the daily limit and nothing else. */
export function claudeSetup(w: { address: string; agentSecret: string; ruleId: number }, origin: string, o: { hideKey?: boolean } = {}) {
  const env = {
    AGENT_SECRET: o.hideKey ? "S••••••••" : w.agentSecret,
    WALLET_ADDRESS: w.address,
    AGENT_RULE_ID: String(w.ruleId),
    SELLER_URL: `${origin}/api/seller`,
    REPORT_URL: `${origin}/api`,
  };
  const flags = Object.entries(env).map(([k, v]) => `-e ${k}=${v}`).join(" ");
  return {
    download: `curl -fsSo "$HOME/leash-mcp.mjs" ${origin}/leash-mcp.mjs`,
    add: `claude mcp add leash ${flags} -- node "$HOME/leash-mcp.mjs"`,
    desktop: JSON.stringify({ mcpServers: { leash: { command: "node", args: ["/full/path/to/leash-mcp.mjs"], env } } }, null, 2),
  };
}
