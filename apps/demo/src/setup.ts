import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { Asset, Contract, Keypair, rpc } from "@stellar/stellar-sdk";
import { fromBaseUnits, fundedKeypair, getNetwork, resolveToken, type NetworkConfig } from "@leash/shared";
import { OwnerWallet, tokenBalance } from "@leash/wallet";
import { needsNewAgent } from "./flags.ts";
import { addTrustline, trusts, USDC_ISSUER } from "./trustline.ts";
import type { Env } from "./env.ts";

export const DAILY_LIMIT = "2.5";
const TOP_UP_BELOW = 50_000_000n; // 5 XLM
const TOP_UP = "20";

async function contractExists(net: NetworkConfig, address: string): Promise<boolean> {
  try {
    const { entries } = await new rpc.Server(net.rpcUrl).getLedgerEntries(new Contract(address).getFootprint());
    return entries.length > 0;
  } catch {
    return false;
  }
}

async function accountExists(net: NetworkConfig, g: string): Promise<boolean> {
  try {
    await new rpc.Server(net.rpcUrl).getAccount(g);
    return true;
  } catch {
    return false;
  }
}

export interface SetupFlags {
  newAgent?: boolean;
  token?: string;
  log?: (s: string) => void;
}

/**
 * Brings a testnet demo to a working state and returns the new env. Idempotent: an existing wallet
 * is kept (topped up if low); everything is recreated if testnet was reset.
 */
export async function setup(env: Env, flags: SetupFlags = {}): Promise<Env> {
  const log = flags.log ?? console.log;
  const net = getNetwork("testnet");
  const e: Env = { ...env, NETWORK: "testnet", TOKEN: flags.token ?? env.TOKEN ?? "XLM" };
  const token = resolveToken(net, e.TOKEN);
  let newAgent = (flags.newAgent ?? false) || needsNewAgent(env, e.TOKEN);

  const walletOk = !!e.WALLET_ADDRESS && !!e.FUNDER_SECRET && (await contractExists(net, e.WALLET_ADDRESS)) && (await accountExists(net, Keypair.fromSecret(e.FUNDER_SECRET).publicKey()));
  if (!walletOk) {
    log("Creating testnet accounts (friendbot)…");
    const [funder, seller, facilitator] = await Promise.all([fundedKeypair(net), fundedKeypair(net), fundedKeypair(net)]);
    const owner = Keypair.random();
    log("Deploying the smart wallet…");
    const wallet = await OwnerWallet.create({ network: "testnet", ownerSecret: owner.secret(), funderSecret: funder.secret() });
    Object.assign(e, {
      FUNDER_SECRET: funder.secret(), OWNER_SECRET: owner.secret(), WALLET_ADDRESS: wallet.address,
      SELLER_ADDRESS: seller.publicKey(), FACILITATOR_SECRET: facilitator.secret(),
    });
    newAgent = true;
    log(`Wallet ${wallet.address}`);
  }
  const wallet = OwnerWallet.load({ network: "testnet", address: e.WALLET_ADDRESS, ownerSecret: e.OWNER_SECRET, funderSecret: e.FUNDER_SECRET });

  if (newAgent || !e.AGENT_SECRET) {
    const agent = Keypair.random();
    const { ruleId } = await wallet.addAgent({ agentPublicKey: agent.publicKey(), token: token.contractId, dailyLimit: DAILY_LIMIT });
    Object.assign(e, { AGENT_SECRET: agent.secret(), AGENT_RULE_ID: String(ruleId) });
    newAgent = true;
    log(`Agent rule ${ruleId}: ${DAILY_LIMIT} ${e.TOKEN}/day`);
  }

  const balance = await tokenBalance(net, token.contractId, wallet.address);
  if (e.TOKEN === "XLM" && balance < TOP_UP_BELOW) {
    await wallet.fund({ token: "XLM", amount: TOP_UP });
    log(`Funded the wallet with ${TOP_UP} XLM`);
  } else if (e.TOKEN !== "XLM" && balance === 0n) {
    throw new Error(`The wallet holds no ${e.TOKEN}. Send some to ${wallet.address} first (e.g. the Circle testnet faucet).`);
  } else {
    log(`Wallet balance ${fromBaseUnits(balance)} ${e.TOKEN}`);
  }

  if (e.TOKEN === "USDC") {
    const usdc = new Asset("USDC", USDC_ISSUER);
    if (!(await trusts(net, e.SELLER_ADDRESS, usdc))) {
      // The seller key is not kept (it only receives), so a seller that cannot take USDC is replaced.
      const seller = await fundedKeypair(net);
      await addTrustline(net, seller, usdc);
      e.SELLER_ADDRESS = seller.publicKey();
      log(`Seller ${seller.publicKey()} now takes USDC (trustline added)`);
    }
  }

  if (newAgent) {
    await wallet.warmUp({ token: token.contractId, agentSecret: e.AGENT_SECRET, ruleId: Number(e.AGENT_RULE_ID) });
    log("Warmed up the agent rule");
  }

  e.WRITE_TOKEN ||= randomBytes(24).toString("hex");
  e.MPP_SECRET_KEY ||= randomBytes(32).toString("hex");
  e.API_URL ||= "http://localhost:4000";
  e.SELLER_URL ||= "http://localhost:4021";
  return e;
}

/** Lists this machine's facilitator for the network view (git-ignored; Task 13 reads it with the shared list). */
export function registerFacilitator(env: Env, path = "data/facilitators.local.json"): void {
  const address = Keypair.fromSecret(env.FACILITATOR_SECRET).publicKey();
  const file = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : { facilitators: [] };
  const list: { address: string; network: string; name: string; protocol: string }[] = file.facilitators;
  if (!list.some((f) => f.address === address)) list.push({ address, network: env.NETWORK, name: "Leash demo", protocol: "x402" });
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify({ facilitators: list }, null, 2) + "\n");
}
