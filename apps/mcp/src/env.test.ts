import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { readAgentEnv } from "./env.ts";

const file = join(mkdtempSync(join(tmpdir(), "leash-env-")), ".env");
writeFileSync(file, "AGENT_SECRET=SFILE\nWALLET_ADDRESS=CFILE\nOWNER_SECRET=SOWNER\nWRITE_TOKEN=T\n");

test("reads only the agent's keys from .env", () => {
  const env = readAgentEnv(file, {});
  expect(env.AGENT_SECRET).toBe("SFILE");
  expect(JSON.stringify(env)).not.toContain("SOWNER");
});

test("an agent given through the environment never mixes with a stray .env", () => {
  const env = readAgentEnv(file, { AGENT_SECRET: "SENV", WALLET_ADDRESS: "CENV", AGENT_RULE_ID: "2", REPORT_URL: "https://x/api" });
  expect(env).toMatchObject({ AGENT_SECRET: "SENV", WALLET_ADDRESS: "CENV", REPORT_URL: "https://x/api" });
  expect(env.WRITE_TOKEN).toBeUndefined();
});
