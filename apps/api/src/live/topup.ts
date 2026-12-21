import { fromBaseUnits, fundedKeypair, toBaseUnits, type NetworkConfig } from "@leash/shared";
import { tokenBalance, transfer } from "@leash/wallet";
import type { TopUpResult } from "../routes/run-agent.ts";

/**
 * Testnet only: when the demo wallet holds less than `below` XLM, funds a throwaway account from Friendbot and moves
 * `amount` XLM of it into the wallet. Needs no secret: the temp key is made and dropped here.
 */
export async function topUpWallet(net: NetworkConfig, wallet: string, o: { below?: string; amount?: string } = {}): Promise<TopUpResult> {
  if (!net.friendbotUrl) throw new Error(`no Friendbot on ${net.name}`);
  const xlm = net.tokens.XLM;
  const before = await tokenBalance(net, xlm, wallet);
  if (before >= toBaseUnits(o.below ?? "20")) return { toppedUp: false, balance: fromBaseUnits(before) };
  const temp = await fundedKeypair(net);
  const amount = toBaseUnits(o.amount ?? "9000");
  const txHash = await transfer(net, { token: xlm, from: temp.publicKey(), to: wallet, amount, source: temp });
  return { toppedUp: true, balance: fromBaseUnits(before + amount), txHash };
}
