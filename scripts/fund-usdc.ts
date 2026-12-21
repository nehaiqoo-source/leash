// Testnet USDC for `npm run demo -- --token USDC`. Circle's faucet (https://faucet.circle.com, "Stellar Testnet")
// pays a G account that trusts USDC, so this script:
//   1. adds a USDC trustline to the setup funder account (from .env) and prints its address for the faucet;
//   2. once USDC has arrived there, moves it into the smart wallet through the USDC SAC.
// Run it, use the faucet, run it again.
import { Asset, BASE_FEE, Horizon, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { fromBaseUnits, getNetwork, toBaseUnits } from "@leash/shared";
import { tokenBalance, transfer } from "@leash/wallet";
import { need, readEnvFile } from "../apps/demo/src/env.ts";

const ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"; // Circle testnet USDC
const env = readEnvFile();
need(env, "FUNDER_SECRET", "WALLET_ADDRESS");
const net = getNetwork("testnet");
const usdc = new Asset("USDC", ISSUER);
const funder = Keypair.fromSecret(env.FUNDER_SECRET);
const horizon = new Horizon.Server(net.horizonUrl);

const account = await horizon.loadAccount(funder.publicKey());
const line = account.balances.find((b) => "asset_code" in b && b.asset_code === "USDC" && b.asset_issuer === ISSUER);
if (!line) {
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: net.passphrase })
    .addOperation(Operation.changeTrust({ asset: usdc }))
    .setTimeout(60)
    .build();
  tx.sign(funder);
  await horizon.submitTransaction(tx);
  console.log("Added a USDC trustline to the funder account.");
}
const held = line ? toBaseUnits(line.balance) : 0n;
if (held === 0n) {
  console.log(`Now get testnet USDC at https://faucet.circle.com (network: Stellar Testnet) for:\n  ${funder.publicKey()}\nthen run this script again.`);
} else {
  const hash = await transfer(net, { token: net.tokens.USDC, from: funder.publicKey(), to: env.WALLET_ADDRESS, amount: held, source: funder });
  const now = await tokenBalance(net, net.tokens.USDC, env.WALLET_ADDRESS);
  console.log(`Moved ${fromBaseUnits(held)} USDC into ${env.WALLET_ADDRESS} (tx ${hash}). Wallet holds ${fromBaseUnits(now)} USDC.`);
  console.log("Next: npm run demo -- --token USDC");
}
