import { describe, expect, test } from "vitest";
import { Address, Keypair, hash, scValToNative, xdr } from "@stellar/stellar-sdk";
import { accountSignatureScVal } from "./smart-account-auth.ts";
import { getNetwork } from "./networks.ts";

const net = getNetwork("testnet");
const signer = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 1));
const account = "CBER2BFOGXZYR6P2ADLUVKPGMFIEIZUJSG6E26I6CG73E3J4MA5HTWH4";
const payload = Buffer.alloc(32, 7);

// stellar-sdk 17 ScVals are objects ({ type, map: [{ key, val }] }); read leaves with scValToNative.
type V = any;
const n = (v: V) => scValToNative(v);
const keys = (m: V) => (m.map ?? []).map((e: V) => n(e.key));

describe("accountSignatureScVal (stellar-accounts v0.8.0 AuthPayload)", () => {
  const sig = accountSignatureScVal(account, signer, [1], payload, net);

  test("is a map of context_rule_ids and signers, in that order", () => {
    expect(keys(sig)).toEqual(["context_rule_ids", "signers"]);
    const ids = (sig as V).map[0].val.vec;
    expect(ids.map(n)).toEqual([1]);
  });

  test("names the signer as External(ed25519 verifier, raw public key)", () => {
    const signers = (sig as V).map[1].val.map;
    expect(signers).toHaveLength(1);
    const [tag, verifier, pubkey] = n(signers[0].key);
    expect(tag).toBe("External");
    expect(verifier).toBe(net.contracts.ed25519Verifier);
    expect(Buffer.from(pubkey)).toEqual(Buffer.from(signer.rawPublicKey()));
  });

  test("signs sha256 of the preimage-v1 digest map {account, context_rule_ids, signature_payload}", () => {
    const sigBytes = (s: V) => Buffer.from(n(s.map[1].val.map[0].val));
    const signature = sigBytes(sig);
    expect(signature).toHaveLength(64);
    const preimage = xdr.ScVal.scvMap([
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("account"), val: xdr.ScVal.scvAddress(Address.fromString(account).toScAddress()) }),
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("context_rule_ids"), val: xdr.ScVal.scvVec([xdr.ScVal.scvU32(1)]) }),
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("signature_payload"), val: xdr.ScVal.scvBytes(payload) }),
    ]);
    expect(signer.verify(hash(preimage.toXDR()), signature)).toBe(true);
    // a different rule id must produce a signature that does not verify against this preimage
    const other = sigBytes(accountSignatureScVal(account, signer, [0], payload, net));
    expect(signer.verify(hash(preimage.toXDR()), other)).toBe(false);
  });

  test("rejects a payload that is not 32 bytes", () => {
    expect(() => accountSignatureScVal(account, signer, [1], Buffer.alloc(31), net)).toThrow();
  });
});
