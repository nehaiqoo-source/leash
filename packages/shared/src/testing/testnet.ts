// Test-only helpers for *.testnet.test.ts files. Not exported from the package index.
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import type { NetworkConfig } from "../networks.ts";

export async function friendbot(net: NetworkConfig, publicKey: string): Promise<void> {
  if (!net.friendbotUrl) throw new Error(`${net.name} has no friendbot`);
  const res = await fetch(`${net.friendbotUrl}?addr=${encodeURIComponent(publicKey)}`);
  if (!res.ok) throw new Error(`friendbot ${res.status}: ${await res.text()}`);
}

export async function fundedKeypair(net: NetworkConfig): Promise<Keypair> {
  const kp = Keypair.random();
  await friendbot(net, kp.publicKey());
  return kp;
}

/** signTransaction callback for stellar-sdk contract clients. */
export const signWith = (kp: Keypair, net: NetworkConfig) => async (txXdr: string) => {
  const tx = TransactionBuilder.fromXDR(txXdr, net.passphrase);
  tx.sign(kp);
  return { signedTxXdr: tx.toXDR() };
};
