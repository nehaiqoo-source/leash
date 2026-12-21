// A classic (G) account takes a non-native asset like USDC only through a trustline.
import { Asset, BASE_FEE, Horizon, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import type { NetworkConfig } from "@leash/shared";

export const USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"; // Circle testnet USDC

type Balance = { asset_type: string; asset_code?: string; asset_issuer?: string };

export function hasTrustline(balances: Balance[], code: string, issuer: string): boolean {
  return balances.some((b) => b.asset_code === code && b.asset_issuer === issuer);
}

/** Adds a trustline for `asset` to the account of `signer`; does nothing if it is already there. */
export async function addTrustline(net: NetworkConfig, signer: Keypair, asset: Asset): Promise<boolean> {
  const horizon = new Horizon.Server(net.horizonUrl);
  const account = await horizon.loadAccount(signer.publicKey());
  if (hasTrustline(account.balances as Balance[], asset.getCode(), asset.getIssuer() ?? "")) return false;
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: net.passphrase })
    .addOperation(Operation.changeTrust({ asset }))
    .setTimeout(60)
    .build();
  tx.sign(signer);
  await horizon.submitTransaction(tx);
  return true;
}

export async function trusts(net: NetworkConfig, address: string, asset: Asset): Promise<boolean> {
  const account = await new Horizon.Server(net.horizonUrl).loadAccount(address);
  return hasTrustline(account.balances as Balance[], asset.getCode(), asset.getIssuer() ?? "");
}
