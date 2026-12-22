// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { attack, changeLimit, createWallet, revokeAgent } from "./actions.ts";
import { loadWallet, saveWallet, type SavedWallet } from "./store.ts";

const chain = vi.hoisted(() => ({ create: vi.fn(), addAgent: vi.fn(), removeAgent: vi.fn(), fund: vi.fn(), warmUp: vi.fn(), balance: vi.fn(), tryAttack: vi.fn() }));
vi.mock("@leash/wallet", async (original) => {
  const { create, balance, tryAttack, ...wallet } = chain;
  return { ...(await original<object>()), OwnerWallet: { create, load: () => wallet }, tokenBalance: balance, tryAttack };
});

const C = "C" + "A".repeat(55);
const secret = () => Keypair.random().secret();
const ready = (): SavedWallet => ({ v: 1, network: "testnet", ownerSecret: secret(), funderSecret: secret(), limit: "2.5", address: C, agentSecret: secret(), ruleId: 1, ready: true, staleRules: [] });
let sent: string[];

beforeEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
  sent = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    sent.push(`${url} ${init?.body ?? ""}`);
    return new Response("{}", { status: String(url).includes("/accounts/") ? 404 : 201 });
  }));
  chain.create.mockResolvedValue({ address: C });
  chain.addAgent.mockResolvedValue({ ruleId: 7 });
  chain.balance.mockResolvedValue(0n);
});

test("a wallet is created, saved, and no secret leaves the browser", async () => {
  const w = await createWallet(undefined, "2.5", () => {});
  expect(w).toMatchObject({ address: C, ruleId: 7, limit: "2.5", ready: true });
  expect(loadWallet()).toEqual(w);
  for (const s of [w.ownerSecret, w.funderSecret, w.agentSecret!]) expect(sent.join("\n")).not.toContain(s);
});

test("creation continues after an error without deploying a second wallet", async () => {
  chain.fund.mockRejectedValueOnce(new Error("network down"));
  await expect(createWallet(undefined, "2.5", () => {})).rejects.toThrow("network down");
  const w = await createWallet(loadWallet(), "2.5", () => {});
  expect(w.ready).toBe(true);
  expect(chain.create).toHaveBeenCalledTimes(1);
  expect(chain.addAgent).toHaveBeenCalledTimes(1);
});

test("a new limit replaces the key and removes the old rule, also when it is interrupted", async () => {
  const before = ready();
  saveWallet(before);
  chain.balance.mockResolvedValue(5n);
  chain.removeAgent.mockRejectedValueOnce(new Error("network down"));
  await expect(changeLimit(before, "5")).rejects.toThrow("network down");
  expect(loadWallet()).toMatchObject({ ready: false, ruleId: 7, staleRules: [1] });
  const w = await createWallet(loadWallet(), "5", () => {});
  expect(chain.removeAgent).toHaveBeenLastCalledWith(1);
  expect(w).toMatchObject({ ready: true, limit: "5", staleRules: [] });
  expect(w.agentSecret).not.toBe(before.agentSecret);
});

test("switching the agent off removes its rule", async () => {
  const w = await revokeAgent(ready());
  expect(chain.removeAgent).toHaveBeenCalledWith(1);
  expect(w.agentSecret).toBeUndefined();
  expect(w.ruleId).toBeUndefined();
});

test("an attack runs with the agent's key only, and a refused overspend is logged on the dashboard", async () => {
  const w = ready();
  chain.tryAttack.mockResolvedValue({ refused: true, code: 3221, reason: "SpendingLimitExceeded" });
  expect(await attack(w, "overspend")).toMatchObject({ refused: true, code: 3221 });
  const target = chain.tryAttack.mock.calls[0][1];
  expect(target).toMatchObject({ address: C, agentSecret: w.agentSecret, ruleId: 1, limit: "2.5", payer: Keypair.fromSecret(w.funderSecret).publicKey() });
  expect(JSON.stringify(target)).not.toContain(w.ownerSecret);
  expect(sent.at(-1)).toContain("blocked_chain");
  expect(sent.at(-1)).toContain("35000000");
});

test("only a refused overspend goes in the log: the other attacks are not payments", async () => {
  chain.tryAttack.mockResolvedValue({ refused: true, code: 3002 });
  await attack(ready(), "add-key");
  chain.tryAttack.mockResolvedValue({ refused: false });
  await attack(ready(), "overspend");
  expect(sent).toEqual([]);
});
