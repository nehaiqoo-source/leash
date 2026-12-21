import { expect, test } from "vitest";
import { cliFlags, needsNewAgent } from "./flags.ts";

test("the demo reads --token and --once", () => {
  expect(cliFlags(["--token", "USDC", "--once"])).toEqual({ once: true, newAgent: false, token: "USDC" });
  expect(cliFlags([])).toEqual({ once: false, newAgent: false, token: undefined });
});

test("switching the token needs a new agent rule, since a rule is bound to one token contract", () => {
  expect(needsNewAgent({ TOKEN: "XLM", AGENT_SECRET: "S" }, "USDC")).toBe(true);
  expect(needsNewAgent({ TOKEN: "XLM", AGENT_SECRET: "S" }, "XLM")).toBe(false);
  expect(needsNewAgent({ AGENT_SECRET: "S" }, "XLM")).toBe(false);
  expect(needsNewAgent({ TOKEN: "XLM" }, "XLM")).toBe(true);
});
