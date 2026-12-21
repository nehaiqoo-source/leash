import { Keypair, contract, nativeToScVal, rpc, scValToNative } from "@stellar/stellar-sdk";
import type { AuthorizeEntry, NetworkConfig } from "@leash/shared";

const signer = (kp: Keypair, net: NetworkConfig) => contract.basicNodeSigner(kp, net.passphrase).signTransaction;

/** Read-only SEP-41 balance. */
export async function tokenBalance(net: NetworkConfig, token: string, address: string): Promise<bigint> {
  const tx = await contract.AssembledTransaction.build({
    contractId: token,
    method: "balance",
    args: [nativeToScVal(address, { type: "address" })],
    networkPassphrase: net.passphrase,
    rpcUrl: net.rpcUrl,
    parseResultXdr: (r) => BigInt(scValToNative(r)),
  });
  return tx.result as bigint;
}

/**
 * Submit a SEP-41 transfer paid for by `source` (a funded G account). When `from` is a smart account,
 * pass `authorize` so its auth entry is signed with the right key and context rule.
 */
export async function transfer(
  net: NetworkConfig,
  o: { token: string; from: string; to: string; amount: bigint; source: Keypair; authorize?: AuthorizeEntry },
): Promise<string> {
  const tx = await contract.AssembledTransaction.build({
    contractId: o.token,
    method: "transfer",
    args: [
      nativeToScVal(o.from, { type: "address" }),
      nativeToScVal(o.to, { type: "address" }),
      nativeToScVal(o.amount, { type: "i128" }),
    ],
    networkPassphrase: net.passphrase,
    rpcUrl: net.rpcUrl,
    publicKey: o.source.publicKey(),
    signTransaction: signer(o.source, net),
    parseResultXdr: (r) => r,
  });
  if (o.authorize) {
    const { sequence } = await new rpc.Server(net.rpcUrl).getLatestLedger();
    await tx.signAuthEntries({ address: o.from, authorizeEntry: o.authorize as never, expiration: sequence + 60 });
    await tx.simulate();
  }
  const sent = await tx.signAndSend();
  return sent.sendTransactionResponse?.hash ?? sent.getTransactionResponse?.txHash ?? "";
}
