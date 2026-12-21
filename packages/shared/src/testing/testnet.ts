// Test-only helpers for *.testnet.test.ts files. Not exported from the package index.
import { type Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import type { NetworkConfig } from "../networks.ts";

export { friendbot, fundedKeypair } from "../friendbot.ts";

/** signTransaction callback for stellar-sdk contract clients. */
export const signWith = (kp: Keypair, net: NetworkConfig) => async (txXdr: string) => {
  const tx = TransactionBuilder.fromXDR(txXdr, net.passphrase);
  tx.sign(kp);
  return { signedTxXdr: tx.toXDR() };
};
