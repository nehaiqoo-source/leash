// The Leash MCP tools as plain functions (server.ts wires them to MCP). They only ever see the agent: the wallet's
// agent key and its on-chain daily limit. No owner key, no raw signing.
import { fromBaseUnits } from "@leash/shared/amounts";
import { BudgetExceededError, ChainRejectedError, type Agent, type Budget } from "@leash/wallet";

export type McpAgent = Pick<Agent, "budget" | "fetch">;

export interface ToolDeps {
  agent: McpAgent;
  /** Token symbol for messages, e.g. "XLM". */
  token: string;
  /** Base URL of the seller whose /.well-known/leash.json lists its paid routes. */
  sellerUrl: string;
  fetch?: typeof fetch;
}

export interface ToolResult {
  [key: string]: unknown;
  content: { type: "text"; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export interface PaidFetchArgs {
  url: string;
  method?: "GET" | "POST";
  body?: string;
}

const MAX_BODY = 4000;
const ok = (text: string, structuredContent?: Record<string, unknown>): ToolResult => ({ content: [{ type: "text", text }], ...(structuredContent && { structuredContent }) });
const fail = (text: string): ToolResult => ({ content: [{ type: "text", text }], isError: true });
const clip = (s: string) => (s.length > MAX_BODY ? `${s.slice(0, MAX_BODY)}… (truncated)` : s);

function isHttpUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

export function createTools(d: ToolDeps) {
  const get = d.fetch ?? fetch;
  const amt = (units: bigint) => `${fromBaseUnits(units)} ${d.token}`;

  return {
    async budget(): Promise<ToolResult> {
      const b = await d.agent.budget();
      return ok(`Budget: ${fromBaseUnits(b.remaining)} of ${amt(b.limit)} left today (spent ${fromBaseUnits(b.spent)})`, {
        limit: fromBaseUnits(b.limit),
        spent: fromBaseUnits(b.spent),
        remaining: fromBaseUnits(b.remaining),
        token: d.token,
      });
    },

    async paidFetch({ url, method = "GET", body }: PaidFetchArgs): Promise<ToolResult> {
      if (!isHttpUrl(url)) return fail("Only http and https URLs can be fetched.");
      try {
        const { response, payment } = await d.agent.fetch(url, { method, body });
        const text = clip(await response.text());
        if (!payment) return ok(`No payment needed. Response: ${text}`, { paid: false, status: response.status });
        return ok(`Paid ${amt(payment.amount)} (tx ${payment.txHash}). Response: ${text}`, {
          paid: true,
          amount: fromBaseUnits(payment.amount),
          tx: payment.txHash,
          status: response.status,
        });
      } catch (err) {
        if (err instanceof BudgetExceededError) {
          return fail(`Over budget: needs ${amt(err.needed)}, ${amt(err.remaining)} left today. Ask the owner to raise the limit.`);
        }
        if (err instanceof ChainRejectedError) return fail("Payment blocked by the wallet's on-chain limit.");
        return fail((err as Error).message);
      }
    },

    async listServices(): Promise<ToolResult> {
      const base = d.sellerUrl.replace(/\/$/, "");
      try {
        const res = await get(`${base}/.well-known/leash.json`);
        if (!res.ok) return fail(`The seller at ${base} answered ${res.status} for /.well-known/leash.json.`);
        const { routes } = (await res.json()) as { routes: { path: string; method: string; price: string; token: string; description?: string }[] };
        const lines = routes.map((r) => `- ${r.method} ${base}${r.path} — ${r.price} ${r.token} per call.${r.description ? ` ${r.description}` : ""}`);
        return ok(`Paid services at ${base}:\n${lines.join("\n")}`);
      } catch (err) {
        return fail(`Could not reach the seller at ${base}: ${(err as Error).message}`);
      }
    },
  };
}

/**
 * Tells the dashboard API which rule this agent now uses (best effort), so its page reads the right budget.
 * Returns false instead of throwing when the API is down: paying does not depend on the dashboard.
 */
export async function registerWithDashboard(o: {
  address: string;
  network: string;
  ruleId: number;
  budget: Budget;
  apiUrl: string;
  writeToken: string;
  fetch?: typeof fetch;
}): Promise<boolean> {
  try {
    const res = await (o.fetch ?? fetch)(`${o.apiUrl}/agents`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${o.writeToken}` },
      body: JSON.stringify({ address: o.address, network: o.network, token: o.budget.token, ruleId: o.ruleId, limit: o.budget.limit.toString(), label: "Claude (MCP)" }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
