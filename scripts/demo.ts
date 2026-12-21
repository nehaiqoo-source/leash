// npm run demo [-- --once] [--token USDC]: testnet setup, API, seller (and dashboard once it exists), then the agent.
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { httpReporter, toBaseUnits } from "@leash/shared";
import { readBudget } from "@leash/wallet";
import { readEnvFile, writeEnvFile, type Env } from "../apps/demo/src/env.ts";
import { registerFacilitator, setup } from "../apps/demo/src/setup.ts";
import { CITIES, registerAgent, runAgent } from "../apps/demo/src/agent.ts";
import { PRICE } from "../apps/demo/src/seller.ts";
import { cliFlags } from "../apps/demo/src/flags.ts";

const { once, token } = cliFlags(process.argv.slice(2));
const children: ChildProcess[] = [];
const stop = () => children.forEach((c) => c.kill());
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => (stop(), process.exit(0)));

let env: Env = await setup(readEnvFile(), { token });
const needed = toBaseUnits(PRICE) * BigInt(CITIES.length - 1);
const { remaining } = await readBudget({ network: "testnet", address: env.WALLET_ADDRESS, ruleId: Number(env.AGENT_RULE_ID), token: env.TOKEN });
if (remaining < needed) {
  console.log("Today's budget is used up: adding a fresh agent so the demo shows 2 paid + 1 blocked.");
  env = await setup(env, { newAgent: true });
}
writeEnvFile(env);
registerFacilitator(env);

const childEnv = { ...process.env, ...env };
const run = (name: string, args: string[]) => {
  const c = spawn("npx", args, { env: childEnv, stdio: ["ignore", "inherit", "inherit"] });
  c.on("exit", (code) => code && console.error(`[${name}] exited with ${code}`));
  children.push(c);
};
run("api", ["tsx", "apps/api/src/server.ts"]);
run("seller", ["tsx", "apps/demo/src/seller.ts"]);
const hasWeb = existsSync("apps/web/index.html");
if (hasWeb) run("web", ["vite", "apps/web", "--port", "5173", "--strictPort"]);

async function waitFor(url: string, ok = (s: number) => s < 500) {
  for (let i = 0; i < 60; i++) {
    try {
      if (ok((await fetch(url)).status)) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`${url} did not come up`);
}
await waitFor(`${env.API_URL}/payments`);
await waitFor(`${env.SELLER_URL}/.well-known/leash.json`);

console.log(`\nAgent budget 2.5 ${env.TOKEN}/day, weather costs 1 ${env.TOKEN}:`);
await registerAgent(env);
const results = await runAgent(env, httpReporter(env.API_URL, env.WRITE_TOKEN));
const paid = results.filter((r) => r.outcome === "paid").length;
const blocked = results.filter((r) => r.outcome === "blocked").length;
console.log(`\n${paid} paid, ${blocked} blocked.`);

// Wait for the API to confirm the payments on chain.
for (let i = 0; i < 30; i++) {
  const { payments } = (await (await fetch(`${env.API_URL}/payments?limit=200`)).json()) as { payments: unknown[] };
  if (payments.length >= paid) break;
  await new Promise((r) => setTimeout(r, 1000));
}
const dashboard = hasWeb ? `http://localhost:5173/agents/${env.WALLET_ADDRESS}` : `${env.API_URL}/agents/${env.WALLET_ADDRESS}`;
console.log(`Dashboard: ${dashboard}`);
if (once) {
  stop();
  process.exit(paid === 2 && blocked === 1 ? 0 : 1);
}
console.log("Running. Ctrl-C to stop.");
