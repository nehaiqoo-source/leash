// Leash MCP server (stdio): lets Claude pay for APIs with the agent's spending-limited wallet.
//   claude mcp add leash -- npm run --silent mcp --prefix "/path/to/leash"   (--silent: npm must not print to stdout)
// Reads only the agent's keys from .env, never the owner's: the worst a leaked agent key can do is the daily limit.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { httpReporter, noopReporter, type NetworkName } from "@leash/shared";
import { Agent } from "@leash/wallet";
import { createTools, registerWithDashboard } from "./tools.ts";

/** Only these keys are read from .env; anything else in the file (owner and funder keys) never enters this process. */
const KEYS = ["NETWORK", "AGENT_SECRET", "WALLET_ADDRESS", "AGENT_RULE_ID", "TOKEN", "SELLER_URL", "API_URL", "WRITE_TOKEN"] as const;
type Key = (typeof KEYS)[number];

function readAgentEnv(path: string): Record<Key, string | undefined> {
  const file: Record<string, string> = {};
  try {
    for (const line of readFileSync(path, "utf8").split("\n")) {
      const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
      if (m && (KEYS as readonly string[]).includes(m[1])) file[m[1]] = m[2];
    }
  } catch {
    // no .env: fall back to the process environment
  }
  return Object.fromEntries(KEYS.map((k) => [k, process.env[k] ?? file[k]])) as Record<Key, string | undefined>;
}

const env = readAgentEnv(join(import.meta.dirname, "..", "..", "..", ".env"));
const missing = (["AGENT_SECRET", "WALLET_ADDRESS", "AGENT_RULE_ID"] as const).filter((k) => !env[k]);
if (missing.length) {
  console.error(`[leash-mcp] missing ${missing.join(", ")} in .env: run \`npm run setup\` first.`);
  process.exit(1);
}

const token = env.TOKEN || "XLM";
const agent = Agent.connect({
  network: (env.NETWORK || "testnet") as NetworkName,
  address: env.WALLET_ADDRESS!,
  agentSecret: env.AGENT_SECRET!,
  ruleId: Number(env.AGENT_RULE_ID),
  token,
  reporter: env.API_URL && env.WRITE_TOKEN ? httpReporter(env.API_URL, env.WRITE_TOKEN) : noopReporter,
});
const tools = createTools({ agent, token: token.startsWith("C") ? "tokens" : token, sellerUrl: env.SELLER_URL || "http://localhost:4021" });

const server = new McpServer({ name: "leash", version: "0.1.0" });

server.registerTool(
  "budget",
  {
    title: "Check spending budget",
    description: "How much this agent wallet may still spend today. The limit is enforced on-chain by the wallet contract.",
    inputSchema: {},
  },
  () => tools.budget(),
);

server.registerTool(
  "paid_fetch",
  {
    title: "Fetch a URL, paying if needed",
    description:
      "Fetches an http(s) URL. If the server asks for payment (HTTP 402, x402), pays from the agent wallet within today's budget and returns the response with the transaction hash. Fails with a clear message when the budget is used up.",
    inputSchema: {
      url: z.string().describe("http or https URL to fetch"),
      method: z.enum(["GET", "POST"]).optional().describe("HTTP method, GET by default"),
      body: z.string().optional().describe("Request body for POST"),
    },
  },
  (args) => tools.paidFetch(args),
);

server.registerTool(
  "list_services",
  {
    title: "List paid services",
    description: "Lists the demo seller's paid API routes and their prices, from its /.well-known/leash.json.",
    inputSchema: {},
  },
  () => tools.listServices(),
);

await server.connect(new StdioServerTransport());
console.error(`[leash-mcp] ready: agent ${env.WALLET_ADDRESS} (rule ${env.AGENT_RULE_ID})`);

if (env.API_URL && env.WRITE_TOKEN) {
  const { API_URL: apiUrl, WRITE_TOKEN: writeToken } = env;
  agent
    .budget()
    .then((budget) => registerWithDashboard({ address: agent.address, network: env.NETWORK || "testnet", ruleId: agent.ruleId, budget, apiUrl, writeToken }))
    .then((ok) => console.error(ok ? "[leash-mcp] dashboard knows this agent" : `[leash-mcp] dashboard at ${apiUrl} not reachable; payments still work`))
    .catch((err: Error) => console.error(`[leash-mcp] could not read the budget: ${err.message}`));
}
