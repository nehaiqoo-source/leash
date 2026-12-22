import { Asset, Networks, StrKey } from "@stellar/stellar-sdk";

export type NetworkName = "testnet" | "mainnet";
export type TokenSymbol = "XLM" | "USDC";

export interface NetworkConfig {
  name: NetworkName;
  caip2: "stellar:testnet" | "stellar:pubnet";
  passphrase: string;
  rpcUrl: string;
  horizonUrl: string;
  friendbotUrl?: string;
  contracts: {
    /** stellar-accounts v0.8.0 account WASM ("preimage-v1" auth digest). */
    accountWasmHash: string;
    ed25519Verifier: string;
    spendingLimitPolicy: string;
  };
  /** SAC contract IDs. */
  tokens: Record<TokenSymbol, string>;
  explorerTx(hash: string): string;
}

const ACCOUNT_WASM_V080 = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";

/** Browsers have no `process`: there only the defaults and overrides apply. */
const fromEnv = (key: string): string | undefined => (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.[key];

export function getNetwork(name: NetworkName, overrides: { rpcUrl?: string } = {}): NetworkConfig {
  if (name === "testnet") {
    return {
      name,
      caip2: "stellar:testnet",
      passphrase: Networks.TESTNET,
      rpcUrl: overrides.rpcUrl ?? fromEnv("TESTNET_RPC_URL") ?? "https://soroban-testnet.stellar.org",
      horizonUrl: "https://horizon-testnet.stellar.org",
      friendbotUrl: "https://friendbot.stellar.org",
      contracts: {
        accountWasmHash: ACCOUNT_WASM_V080,
        ed25519Verifier: "CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4",
        spendingLimitPolicy: "CC3CEYQAP6NPNFIYSWL5MVZRCPJZGWX4XO7WDEJOUVGO2FZX5OONYPA5",
      },
      tokens: {
        XLM: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
        USDC: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
      },
      explorerTx: (hash) => `https://stellar.expert/explorer/testnet/tx/${hash}`,
    };
  }
  const rpcUrl = overrides.rpcUrl ?? fromEnv("MAINNET_RPC_URL");
  if (!rpcUrl) {
    throw new Error("Mainnet is read-only and needs an RPC provider: set MAINNET_RPC_URL.");
  }
  return {
    name,
    caip2: "stellar:pubnet",
    passphrase: Networks.PUBLIC,
    rpcUrl,
    horizonUrl: "https://horizon.stellar.org",
    contracts: {
      accountWasmHash: ACCOUNT_WASM_V080,
      ed25519Verifier: "CBOOZV2BK5OETGL4Q4KGEBESPRLJFN7DOFWDT7OZGLD7EQEZUVOWUEMC",
      spendingLimitPolicy: "CDB2CVES2QMAL73US4EEAM43B4V3MBEP4K6I2UM7XZ25O4GGQE5CY3UG",
    },
    tokens: {
      XLM: Asset.native().contractId(Networks.PUBLIC),
      USDC: "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75",
    },
    explorerTx: (hash) => `https://stellar.expert/explorer/public/tx/${hash}`,
  };
}

export interface ResolvedToken {
  contractId: string;
  symbol?: TokenSymbol;
  decimals: 7;
}

/** Accepts "XLM" / "USDC" or a C... contract id. All Stellar SAC tokens use 7 decimals. */
export function resolveToken(net: NetworkConfig, tokenOrContract: string): ResolvedToken {
  const entries = Object.entries(net.tokens) as [TokenSymbol, string][];
  const bySymbol = entries.find(([sym]) => sym === tokenOrContract);
  if (bySymbol) return { contractId: bySymbol[1], symbol: bySymbol[0], decimals: 7 };
  if (StrKey.isValidContract(tokenOrContract)) {
    const known = entries.find(([, id]) => id === tokenOrContract);
    return known
      ? { contractId: tokenOrContract, symbol: known[0], decimals: 7 }
      : { contractId: tokenOrContract, decimals: 7 };
  }
  throw new Error(`Unknown token ${JSON.stringify(tokenOrContract)}: use XLM, USDC or a C... contract id`);
}
