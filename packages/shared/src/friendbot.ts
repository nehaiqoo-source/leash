import { Keypair } from "@stellar/stellar-sdk";
import type { NetworkConfig } from "./networks.ts";

/** Fund a testnet account with friendbot (10,000 XLM). */
export async function friendbot(net: NetworkConfig, publicKey: string): Promise<void> {
  if (!net.friendbotUrl) throw new Error(`${net.name} has no friendbot`);
  const res = await fetch(`${net.friendbotUrl}?addr=${encodeURIComponent(publicKey)}`);
  if (!res.ok) throw new Error(`friendbot ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

export async function fundedKeypair(net: NetworkConfig): Promise<Keypair> {
  const kp = Keypair.random();
  await friendbot(net, kp.publicKey());
  return kp;
}
