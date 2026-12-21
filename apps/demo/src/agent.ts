// Scripted demo agent: asks for weather in three cities with a 2.5 XLM/day on-chain budget.
import { fileURLToPath } from "node:url";
import { fromBaseUnits, httpReporter, noopReporter, type NetworkName, type Reporter } from "@leash/shared";
import { Agent, BudgetExceededError, ChainRejectedError, readBudget } from "@leash/wallet";
import { need, readEnvFile, type Env } from "./env.ts";

export const CITIES = ["Delhi", "Mumbai", "Pune"];
export type Outcome = { city: string; outcome: "paid" | "blocked" | "failed"; detail: string };

/** Tell the API about this agent so the dashboard can show it (idempotent). */
export async function registerAgent(env: Env): Promise<void> {
  const network = (env.NETWORK || "testnet") as NetworkName;
  const token = env.TOKEN || "XLM";
  const ruleId = Number(env.AGENT_RULE_ID);
  const budget = await readBudget({ network, address: env.WALLET_ADDRESS, ruleId, token });
  const res = await fetch(`${env.API_URL}/agents`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${env.WRITE_TOKEN}` },
    body: JSON.stringify({ address: env.WALLET_ADDRESS, network, token: budget.token, ruleId, limit: budget.limit.toString(), label: "demo weather agent" }),
  });
  if (!res.ok) throw new Error(`register agent: HTTP ${res.status}`);
}

export async function runAgent(env: Env, reporter: Reporter = noopReporter, log = console.log): Promise<Outcome[]> {
  need(env, "WALLET_ADDRESS", "AGENT_SECRET", "AGENT_RULE_ID", "SELLER_URL");
  const network = (env.NETWORK || "testnet") as NetworkName;
  const agent = Agent.connect({
    network, address: env.WALLET_ADDRESS, agentSecret: env.AGENT_SECRET, ruleId: Number(env.AGENT_RULE_ID), token: env.TOKEN || "XLM", reporter,
  });
  const out: Outcome[] = [];
  for (const city of CITIES) {
    try {
      const { response, payment } = await agent.fetch(`${env.SELLER_URL}/weather?city=${encodeURIComponent(city)}`);
      const w = (await response.json()) as { tempC: number; condition: string };
      const detail = `${city}: ${w.tempC}°C ${w.condition} — paid ${fromBaseUnits(payment?.amount ?? 0n)} ${env.TOKEN || "XLM"} tx ${payment?.txHash}`;
      log(`✓ ${detail}`);
      out.push({ city, outcome: "paid", detail });
    } catch (err) {
      if (err instanceof BudgetExceededError || err instanceof ChainRejectedError) {
        const detail =
          err instanceof BudgetExceededError
            ? `over budget (needs ${fromBaseUnits(err.needed)}, ${fromBaseUnits(err.remaining)} left today)`
            : err.message;
        log(`✗ ${city}: blocked: ${detail}`);
        out.push({ city, outcome: "blocked", detail });
      } else {
        log(`! ${city}: failed: ${(err as Error).message}`);
        out.push({ city, outcome: "failed", detail: (err as Error).message });
      }
    }
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = { ...readEnvFile(), ...process.env } as Env;
  need(env, "API_URL", "WRITE_TOKEN");
  await registerAgent(env);
  await runAgent(env, httpReporter(env.API_URL, env.WRITE_TOKEN));
}
