// Sets up the live testnet demo: its own smart wallet, agent rule, seller and facilitator, kept in .env.live
// (git-ignored), then copies only what the site needs to Vercel's production env with the Vercel CLI.
// The owner and funder keys stay in .env.live on this machine: the live site can never raise its own limit.
//   npx tsx scripts/setup-live.ts [--new-agent] [--no-push]
import { spawnSync } from "node:child_process";
import { Keypair } from "@stellar/stellar-sdk";
import { readEnvFile, writeEnvFile } from "../apps/demo/src/env.ts";
import { setup } from "../apps/demo/src/setup.ts";

const PATH = ".env.live";
const PROJECT = process.env.VERCEL_PROJECT ?? "leash";
const SCOPE = process.env.VERCEL_SCOPE ?? "nehaiqoo-sources-projects";

const env = await setup(readEnvFile(PATH), { newAgent: process.argv.includes("--new-agent") });
writeEnvFile(env, PATH);
console.log(`Live wallet ${env.WALLET_ADDRESS}, agent rule ${env.AGENT_RULE_ID}, seller ${env.SELLER_ADDRESS}`);
console.log(`Live facilitator ${Keypair.fromSecret(env.FACILITATOR_SECRET).publicKey()} (list it in data/facilitators.json)`);

if (!process.argv.includes("--no-push")) {
  const secrets = ["AGENT_SECRET", "FACILITATOR_SECRET", "MPP_SECRET_KEY"];
  const config = ["WALLET_ADDRESS", "AGENT_RULE_ID", "SELLER_ADDRESS", "TOKEN"];
  for (const key of [...secrets, ...config]) {
    const type = secrets.includes(key) ? "secret" : "config";
    const r = spawnSync("vercel", ["--scope", SCOPE, "env", "add", key, "--environment", "production", "--type", type, "-p", PROJECT, "--force"], {
      input: env[key],
      stdio: ["pipe", "ignore", "pipe"],
    });
    if (r.status !== 0) throw new Error(`vercel env add ${key} failed: ${r.stderr.toString().split("\n").find((l) => l.trim()) ?? r.status}`);
    console.log(`• ${key} set on Vercel (${type})`);
  }
  console.log("Redeploy production for the new values to take effect.");
}
