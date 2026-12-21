// Signing Soroban auth entries for an OpenZeppelin smart account (stellar-accounts v0.8.0).
// The account's __check_auth expects an AuthPayload map { context_rule_ids, signers } where each
// External ed25519 signer signs sha256(XDR of { account, context_rule_ids, signature_payload })
// ("preimage-v1" digest). Proven on testnet in spike/x402-smart-account.mjs.
import { Address, Keypair, authorizeEntry, hash, xdr } from "@stellar/stellar-sdk";
import type { NetworkConfig } from "./networks.ts";

/** Same shape as stellar-sdk's authorizeEntry; x402's client accepts it as an override for C accounts. */
export type AuthorizeEntry = (
  entry: Parameters<typeof authorizeEntry>[0],
  signer: unknown,
  validUntilLedgerSeq: number,
  networkPassphrase?: string,
) => ReturnType<typeof authorizeEntry>;

const sym = (s: string) => xdr.ScVal.scvSymbol(s);
const entry = (key: string, val: xdr.ScVal) => new xdr.ScMapEntry({ key: sym(key), val });

/** The on-chain Signer value External(verifier, raw ed25519 public key). */
export function externalSignerScVal(signer: Keypair, net: NetworkConfig): xdr.ScVal {
  return xdr.ScVal.scvVec([
    sym("External"),
    xdr.ScVal.scvAddress(Address.fromString(net.contracts.ed25519Verifier).toScAddress()),
    xdr.ScVal.scvBytes(signer.rawPublicKey()),
  ]);
}

export function accountSignatureScVal(
  account: string,
  signer: Keypair,
  ruleIds: number[],
  signaturePayload: Uint8Array,
  net: NetworkConfig,
): xdr.ScVal {
  if (signaturePayload.length !== 32) {
    throw new Error(`Signature payload must be 32 bytes (got ${signaturePayload.length})`);
  }
  const ids = xdr.ScVal.scvVec(ruleIds.map((id) => xdr.ScVal.scvU32(id)));
  const preimage = xdr.ScVal.scvMap([
    entry("account", xdr.ScVal.scvAddress(Address.fromString(account).toScAddress())),
    entry("context_rule_ids", ids),
    entry("signature_payload", xdr.ScVal.scvBytes(Buffer.from(signaturePayload))),
  ]);
  const signature = signer.sign(hash(preimage.toXDR()));
  return xdr.ScVal.scvMap([
    entry("context_rule_ids", ids),
    entry("signers", xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: externalSignerScVal(signer, net), val: xdr.ScVal.scvBytes(signature) })])),
  ]);
}

/** An authorizeEntry replacement that signs for `account` with `signer` under the given context rules. */
export function accountAuthorizer(account: string, signer: Keypair, ruleIds: number[], net: NetworkConfig): AuthorizeEntry {
  return (authEntry, _walletSigner, validUntilLedgerSeq, networkPassphrase = net.passphrase) =>
    authorizeEntry(
      authEntry,
      async (_preimage: unknown, payload: Uint8Array) => ({
        signatureScVal: accountSignatureScVal(account, signer, ruleIds, payload, net),
      }),
      validUntilLedgerSeq,
      networkPassphrase,
    );
}
