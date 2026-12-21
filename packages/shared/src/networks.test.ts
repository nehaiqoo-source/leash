import { afterEach, describe, expect, test } from "vitest";
import { Asset, Networks } from "@stellar/stellar-sdk";
import { getNetwork, resolveToken } from "./networks.ts";

const TESTNET_XLM = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";

describe("getNetwork", () => {
  afterEach(() => {
    delete process.env.MAINNET_RPC_URL;
  });

  test("testnet has the deployed stellar-accounts v0.8.0 contracts", () => {
    const net = getNetwork("testnet");
    expect(net.caip2).toBe("stellar:testnet");
    expect(net.passphrase).toBe(Networks.TESTNET);
    expect(net.contracts.accountWasmHash).toBe("c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1");
    expect(net.contracts.ed25519Verifier).toBe("CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4");
    expect(net.contracts.spendingLimitPolicy).toBe("CC3CEYQAP6NPNFIYSWL5MVZRCPJZGWX4XO7WDEJOUVGO2FZX5OONYPA5");
    expect(net.tokens.XLM).toBe(TESTNET_XLM);
    expect(net.tokens.USDC).toBe("CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA");
    expect(net.explorerTx("ab")).toBe("https://stellar.expert/explorer/testnet/tx/ab");
  });

  test("rpcUrl can be overridden", () => {
    expect(getNetwork("testnet", { rpcUrl: "http://x" }).rpcUrl).toBe("http://x");
  });

  test("mainnet needs MAINNET_RPC_URL", () => {
    expect(() => getNetwork("mainnet")).toThrow(/MAINNET_RPC_URL/);
    process.env.MAINNET_RPC_URL = "https://rpc.example";
    const net = getNetwork("mainnet");
    expect(net.caip2).toBe("stellar:pubnet");
    expect(net.tokens.XLM).toBe(Asset.native().contractId(Networks.PUBLIC));
    expect(net.explorerTx("ab")).toBe("https://stellar.expert/explorer/public/tx/ab");
  });
});

describe("resolveToken", () => {
  const net = getNetwork("testnet");

  test("resolves a symbol", () => {
    expect(resolveToken(net, "XLM")).toEqual({ contractId: TESTNET_XLM, symbol: "XLM", decimals: 7 });
  });

  test("resolves a known contract id back to its symbol", () => {
    expect(resolveToken(net, TESTNET_XLM).symbol).toBe("XLM");
  });

  test("passes through an unknown contract id", () => {
    const c = "CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4";
    expect(resolveToken(net, c)).toEqual({ contractId: c, decimals: 7 });
  });

  test("rejects anything else", () => {
    expect(() => resolveToken(net, "DOGE")).toThrow();
  });
});
