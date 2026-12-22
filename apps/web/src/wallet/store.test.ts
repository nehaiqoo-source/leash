// @vitest-environment jsdom
import { beforeEach, expect, test } from "vitest";
import { clearWallet, loadWallet, parseBackup, saveWallet, type SavedWallet } from "./store.ts";

const S = "S" + "A".repeat(55);
const C = "C" + "A".repeat(55);
const w: SavedWallet = { v: 1, network: "testnet", ownerSecret: S, funderSecret: S, limit: "2.5", address: C, agentSecret: S, ruleId: 1, ready: true, staleRules: [] };
beforeEach(() => localStorage.clear());

test("a wallet survives a reload and can be cleared", () => {
  expect(loadWallet()).toBeUndefined();
  saveWallet(w);
  expect(loadWallet()).toEqual(w);
  clearWallet();
  expect(loadWallet()).toBeUndefined();
});

test("broken storage and wrong files are refused instead of crashing the page", () => {
  localStorage.setItem("leash.wallet", "{oops");
  expect(loadWallet()).toBeUndefined();
  expect(parseBackup("not json")).toBeUndefined();
  expect(parseBackup(JSON.stringify({ ...w, network: "mainnet" }))).toBeUndefined();
  expect(parseBackup(JSON.stringify({ ...w, address: "GABC" }))).toBeUndefined();
  expect(parseBackup(JSON.stringify(w))).toEqual(w);
});
