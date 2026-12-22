// Everything the wallet page does on the chain, straight from the browser. Loaded on demand: it pulls in the Stellar SDK.
import { Keypair } from "@stellar/stellar-sdk";
import { accountAuthorizer, friendbot, fromBaseUnits, getNetwork, signedReporter, signMessage, toBaseUnits } from "@leash/shared";
import { Agent, BudgetExceededError, ChainRejectedError, isChainRejection, OwnerWallet, tokenBalance, transfer } from "@leash/wallet";
import { saveWallet, type SavedWallet } from "./store.ts";

export type OnStep = (step: number) => void;
export interface BuyResult { outcome: "paid" | "blocked_sdk" | "blocked_chain" | "failed"; message: string; txHash?: string }

const net = getNetwork("testnet");
const FUND = "500";
const CITIES = ["Delhi", "Mumbai", "Pune", "Bengaluru", "Kolkata", "Chennai", "Jaipur"];

const save = (w: SavedWallet, change: Partial<SavedWallet>): SavedWallet => {
  const next = { ...w, ...change };
  saveWallet(next);
  return next;
};
const owner = (w: SavedWallet) => OwnerWallet.load({ network: "testnet", address: w.address!, ownerSecret: w.ownerSecret, funderSecret: w.funderSecret });

async function accountExists(address: string): Promise<boolean> {
  const res = await fetch(`${net.horizonUrl}/accounts/${address}`);
  if (!res.ok && res.status !== 404) throw new Error(`Stellar testnet answered ${res.status}. Try again in a moment.`);
  return res.ok;
}

/** Puts the wallet on the dashboard. The API checks the signature and reads the rule from the chain itself. */
async function register(w: SavedWallet): Promise<void> {
  const body = { address: w.address, ruleId: w.ruleId, agentPublicKey: Keypair.fromSecret(w.agentSecret!).publicKey(), at: new Date().toISOString() };
  const res = await fetch("/api/wallets", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(signMessage("register", body, w.agentSecret!)) });
  if (!res.ok) throw new Error(`The dashboard could not add this wallet: ${((await res.json().catch(() => ({}))) as { error?: string }).error ?? `HTTP ${res.status}`}`);
}

/** Saved after every step, so a closed tab or a network error continues where it stopped. */
export async function createWallet(saved: SavedWallet | undefined, limit: string, onStep: OnStep): Promise<SavedWallet> {
  let w = saved ?? save({ v: 1, network: "testnet", ownerSecret: Keypair.random().secret(), funderSecret: Keypair.random().secret(), limit, ready: false, staleRules: [] }, {});
  onStep(0);
  const funder = Keypair.fromSecret(w.funderSecret).publicKey();
  if (!(await accountExists(funder))) await friendbot(net, funder);
  onStep(1);
  if (!w.address) {
    const { address } = await OwnerWallet.create({ network: "testnet", ownerSecret: w.ownerSecret, funderSecret: w.funderSecret });
    w = save(w, { address });
  }
  onStep(2);
  if (w.ruleId === undefined) w = await newAgent(w, limit);
  onStep(3);
  if ((await tokenBalance(net, net.tokens.XLM, w.address!)) === 0n) await owner(w).fund({ token: "XLM", amount: FUND });
  onStep(4);
  w = await removeStale(w);
  await owner(w).warmUp({ token: "XLM", agentSecret: w.agentSecret!, ruleId: w.ruleId! });
  await register(w);
  return save(w, { ready: true });
}

async function newAgent(w: SavedWallet, limit: string): Promise<SavedWallet> {
  const agent = Keypair.random();
  const { ruleId } = await owner(w).addAgent({ agentPublicKey: agent.publicKey(), token: "XLM", dailyLimit: limit });
  return save(w, { agentSecret: agent.secret(), ruleId, limit, ready: false, staleRules: w.ruleId === undefined ? w.staleRules : [...w.staleRules, w.ruleId] });
}

async function removeStale(w: SavedWallet): Promise<SavedWallet> {
  for (const id of w.staleRules) {
    await owner(w).removeAgent(id);
    w = save(w, { staleRules: w.staleRules.filter((r) => r !== id) });
  }
  return w;
}

/** A new agent key with the new limit; the old key stops working. */
export async function changeLimit(w: SavedWallet, limit: string): Promise<SavedWallet> {
  // Not ready until the old rule is gone and the new one works: an interrupted change continues like a creation.
  return createWallet(await newAgent(w, limit), limit, () => {});
}

/** Takes the agent's rule off the chain: its key, wherever it was copied to, can no longer pay for anything. */
export async function revokeAgent(w: SavedWallet): Promise<SavedWallet> {
  if (w.ruleId !== undefined) w = save(w, { agentSecret: undefined, ruleId: undefined, staleRules: [...w.staleRules, w.ruleId] });
  return removeStale(w);
}

const reporter = (w: SavedWallet) => signedReporter(`${location.origin}/api`, w.agentSecret!);

/** The agent buys one weather report over x402, within its budget. */
export async function buyWeather(w: SavedWallet): Promise<BuyResult> {
  const agent = Agent.connect({ network: "testnet", address: w.address!, agentSecret: w.agentSecret!, ruleId: w.ruleId!, token: "XLM", reporter: reporter(w) });
  const city = CITIES[Math.floor(Math.random() * CITIES.length)];
  try {
    const { response, payment } = await agent.fetch(`${location.origin}/api/seller/weather?city=${city}`);
    if (!payment) return { outcome: "failed", message: `The seller answered HTTP ${response.status} without asking for a payment.` };
    const r = (await response.json()) as { tempC: number; condition: string };
    return { outcome: "paid", txHash: payment.txHash, message: `Paid ${fromBaseUnits(payment.amount)} XLM for the weather in ${city}: ${r.tempC}°C, ${r.condition}.` };
  } catch (err) {
    if (err instanceof BudgetExceededError) return { outcome: "blocked_sdk", message: `Not enough budget: this costs ${fromBaseUnits(err.needed)} XLM and ${fromBaseUnits(err.remaining)} is left today.` };
    if (err instanceof ChainRejectedError) return { outcome: "blocked_chain", message: "The wallet contract refused the payment." };
    return { outcome: "failed", message: (err as Error).message };
  }
}

/** A rogue agent: signs a transfer of 1 XLM more than the whole daily limit with its key, skipping every check of ours. */
export async function overspend(w: SavedWallet): Promise<BuyResult> {
  const amount = toBaseUnits(w.limit) + toBaseUnits("1");
  const funder = Keypair.fromSecret(w.funderSecret);
  try {
    await transfer(net, {
      token: net.tokens.XLM, from: w.address!, to: funder.publicKey(), amount, source: funder,
      authorize: accountAuthorizer(w.address!, Keypair.fromSecret(w.agentSecret!), [w.ruleId!], net),
    });
  } catch (err) {
    if (!isChainRejection(err)) return { outcome: "failed", message: (err as Error).message };
    await reporter(w).attempt({
      agent: w.address!, network: "testnet", url: `${location.origin}/overspend-test`, amount: amount.toString(), token: net.tokens.XLM,
      outcome: "blocked_chain", reason: "Refused by the wallet's on-chain limit", createdAt: new Date().toISOString(),
    });
    return { outcome: "blocked_chain", message: `The agent signed a payment of ${fromBaseUnits(amount)} XLM, more than its daily limit. The wallet contract refused it.` };
  }
  return { outcome: "failed", message: `The payment of ${fromBaseUnits(amount)} XLM went through. The limit did not hold: please report this.` };
}
