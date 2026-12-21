// Command-line flags shared by `npm run demo` and `npm run setup`.
import type { Env } from "./env.ts";

export function cliFlags(args: string[]): { once: boolean; newAgent: boolean; token?: string } {
  const at = args.indexOf("--token");
  return { once: args.includes("--once"), newAgent: args.includes("--new-agent"), token: at >= 0 ? args[at + 1] : undefined };
}

/** An agent rule is bound to one token contract, so a new token (or no agent yet) needs a new rule. */
export function needsNewAgent(env: Partial<Env>, token: string): boolean {
  return !env.AGENT_SECRET || (!!env.TOKEN && env.TOKEN !== token);
}
