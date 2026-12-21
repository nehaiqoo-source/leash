import { existsSync, readFileSync, writeFileSync } from "node:fs";

export type Env = Record<string, string>;

export const ENV_KEYS = [
  "NETWORK", "TOKEN", "FUNDER_SECRET", "OWNER_SECRET", "AGENT_SECRET", "WALLET_ADDRESS", "AGENT_RULE_ID",
  "SELLER_ADDRESS", "FACILITATOR_SECRET", "MPP_SECRET_KEY", "API_URL", "WRITE_TOKEN", "SELLER_URL",
  "MAINNET_RPC_URL", "DATABASE_URL",
];

export function readEnvFile(path = ".env"): Env {
  if (!existsSync(path)) return {};
  const env: Env = {};
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) env[m[1]] = m[2];
  }
  return env;
}

export function writeEnvFile(env: Env, path = ".env"): void {
  const keys = [...ENV_KEYS, ...Object.keys(env).filter((k) => !ENV_KEYS.includes(k))];
  const body = keys.filter((k) => env[k] !== undefined).map((k) => `${k}=${env[k]}`).join("\n");
  writeFileSync(path, `# Written by npm run setup. Secrets: never commit this file.\n${body}\n`, { mode: 0o600 });
}

export function need(env: Env, ...keys: string[]): void {
  const missing = keys.filter((k) => !env[k]);
  if (missing.length) throw new Error(`Missing ${missing.join(", ")} in .env — run: npm run setup`);
}
