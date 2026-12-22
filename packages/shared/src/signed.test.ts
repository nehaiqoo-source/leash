import { afterEach, expect, test, vi } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { signMessage, signedReporter, verifyMessage } from "./signed.ts";

afterEach(() => vi.unstubAllGlobals());
const agent = Keypair.random();

test("a signed message verifies only for its signer, its purpose and its exact content", () => {
  const m = signMessage("attempt", { agent: "C1", amount: "1" }, agent.secret());
  expect(verifyMessage("attempt", m, agent.publicKey())).toEqual({ agent: "C1", amount: "1" });
  expect(verifyMessage("attempt", m, Keypair.random().publicKey())).toBeUndefined();
  expect(verifyMessage("register", m, agent.publicKey())).toBeUndefined();
  expect(verifyMessage("attempt", { ...m, payload: m.payload.replace('"1"', '"2"') }, agent.publicKey())).toBeUndefined();
  expect(verifyMessage("attempt", { payload: "{}", signature: "junk" }, agent.publicKey())).toBeUndefined();
  expect(verifyMessage("attempt", m, "not a key")).toBeUndefined();
});

test("the signed reporter sends attempts without the secret and never throws", async () => {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response("{}", { status: 201 }));
  vi.stubGlobal("fetch", fetch);
  const a = { agent: "C1", network: "testnet" as const, url: "https://x/w", amount: "1", token: "T", outcome: "paid" as const, createdAt: "2026-12-22T10:00:00.000Z" };
  await signedReporter("https://leash.example/api/", agent.secret()).attempt(a);
  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe("https://leash.example/api/wallets/attempts");
  expect(String(init.body)).not.toContain(agent.secret());
  expect(verifyMessage("attempt", JSON.parse(String(init.body)), agent.publicKey())).toEqual(a);
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await expect(signedReporter("https://x", agent.secret()).attempt(a)).resolves.toBeUndefined();
});
