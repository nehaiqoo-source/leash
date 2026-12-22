import { expect, test } from "vitest";
import { claudeSetup, limitError } from "./connect.ts";

const w = { address: "CWALLET", agentSecret: "SAGENT", ownerSecret: "SOWNER", funderSecret: "SFUNDER", ruleId: 3 };

test("Claude gets the agent's key only, never the owner's or the funder's", () => {
  const s = claudeSetup(w, "https://leash.example");
  for (const text of [s.download, s.add, s.desktop]) {
    expect(text).not.toContain("SOWNER");
    expect(text).not.toContain("SFUNDER");
  }
  expect(s.download).toBe('curl -fsSo "$HOME/leash-mcp.mjs" https://leash.example/leash-mcp.mjs');
  expect(s.add).toBe('claude mcp add leash -e AGENT_SECRET=SAGENT -e WALLET_ADDRESS=CWALLET -e AGENT_RULE_ID=3 -e SELLER_URL=https://leash.example/api/seller -e REPORT_URL=https://leash.example/api -- node "$HOME/leash-mcp.mjs"');
  expect(JSON.parse(s.desktop).mcpServers.leash.env.AGENT_SECRET).toBe("SAGENT");
});

test("the commands on screen hide the key", () => {
  const s = claudeSetup(w, "https://leash.example", { hideKey: true });
  expect(s.add + s.desktop).not.toContain("SAGENT");
});

test("a daily limit must be a positive amount of at most 100 XLM", () => {
  expect(limitError("2.5")).toBeUndefined();
  expect(limitError("100")).toBeUndefined();
  for (const bad of ["", "0", "-1", "abc", "1e3", "100.1", "0.00000001"]) expect(limitError(bad), bad).toMatch(/limit/i);
});
