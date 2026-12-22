import { afterEach, expect, test, vi } from "vitest";
import { getNetwork } from "./networks.ts";

afterEach(() => vi.unstubAllGlobals());

test("the network config works in a browser, where there is no process", () => {
  vi.stubGlobal("process", undefined);
  expect(getNetwork("testnet").rpcUrl).toBe("https://soroban-testnet.stellar.org");
  expect(() => getNetwork("mainnet")).toThrow(/MAINNET_RPC_URL/);
});
