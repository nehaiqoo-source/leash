import { readFileSync } from "node:fs";

/** Only these keys are read from .env; anything else in the file (owner and funder keys) never enters this process. */
const KEYS = ["NETWORK", "AGENT_SECRET", "WALLET_ADDRESS", "AGENT_RULE_ID", "TOKEN", "SELLER_URL", "API_URL", "WRITE_TOKEN", "REPORT_URL"] as const;
type Key = (typeof KEYS)[number];

/** The agent from the process environment (how the site's setup command passes it), else from the repo's .env. */
export function readAgentEnv(path: string, environment: Record<string, string | undefined>): Record<Key, string | undefined> {
  const file: Record<string, string> = {};
  if (!environment.AGENT_SECRET) {
    try {
      for (const line of readFileSync(path, "utf8").split("\n")) {
        const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
        if (m && (KEYS as readonly string[]).includes(m[1])) file[m[1]] = m[2];
      }
    } catch {
      // no .env
    }
  }
  return Object.fromEntries(KEYS.map((k) => [k, environment[k] ?? file[k]])) as Record<Key, string | undefined>;
}
