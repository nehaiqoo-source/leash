import { describe, expect, test } from "vitest";
import { Account, Address, Keypair, Networks, Operation, TransactionBuilder, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { getNetwork } from "@leash/shared";
import { createLeashFacilitator, filterPolicyEvents, payerKind, smartAccountFeeCeiling } from "./facilitator.ts";

const net = getNetwork("testnet");
const POLICY = net.contracts.spendingLimitPolicy;
const UNKNOWN = "CBER2BFOGXZYR6P2ADLUVKPGMFIEIZUJSG6E26I6CG73E3J4MA5HTWH4";

// Shaped like what @x402/stellar reads from simulateTransaction's events:
// d.event.type.name, d.event.contractId (an xdr ContractId), d.event.body.v0.topics.
const event = (contract: string, topic: string) =>
  ({
    inSuccessfulContractCall: true,
    event: {
      type: { name: "contract" },
      contractId: (Address.fromString(contract).toScAddress() as any).contractId,
      body: { v0: { topics: [xdr.ScVal.scvSymbol(topic)], data: xdr.ScVal.scvVoid() } },
    },
  }) as never;
const contractOf = (d: any) => Address.fromScAddress(xdr.ScAddress.scAddressTypeContract(d.event.contractId)).toString();

describe("filterPolicyEvents", () => {
  test("drops events from allowlisted policy contracts and keeps the transfer", () => {
    const kept = filterPolicyEvents([event(POLICY, "spending_limit"), event(net.tokens.XLM, "transfer")], new Set([POLICY]));
    expect(kept.map(contractOf)).toEqual([net.tokens.XLM]);
  });

  test("keeps events from any other contract, so the library still rejects them", () => {
    const kept = filterPolicyEvents([event(UNKNOWN, "mint"), event(net.tokens.XLM, "transfer")], new Set([POLICY]));
    expect(kept.map(contractOf)).toEqual([UNKNOWN, net.tokens.XLM]);
  });

  test("keeps events with no contract id", () => {
    const system = { inSuccessfulContractCall: true, event: { type: { name: "system" } } } as never;
    expect(filterPolicyEvents([system], new Set([POLICY]))).toHaveLength(1);
  });
});

function payloadFrom(from: string) {
  const source = Keypair.random().publicKey();
  const tx = new TransactionBuilder(new Account(source, "0"), { fee: "100", networkPassphrase: Networks.TESTNET })
    .addOperation(
      Operation.invokeContractFunction({
        contract: net.tokens.XLM,
        function: "transfer",
        args: [nativeToScVal(from, { type: "address" }), nativeToScVal(source, { type: "address" }), nativeToScVal(10_000_000n, { type: "i128" })],
      }),
    )
    .setTimeout(60)
    .build();
  return { x402Version: 2, accepted: { network: net.caip2 }, payload: { transaction: tx.toXDR() } } as never;
}

describe("payerKind", () => {
  test("a smart-account payer is C", () => {
    expect(payerKind(payloadFrom(UNKNOWN))).toBe("C");
  });
  test("a classic account payer is G", () => {
    expect(payerKind(payloadFrom(Keypair.random().publicKey()))).toBe("G");
  });
  test("an unreadable payload counts as G (the stricter ceiling)", () => {
    expect(payerKind({ x402Version: 2, accepted: { network: net.caip2 }, payload: { transaction: "nope" } } as never)).toBe("G");
  });
});

test("getSupported advertises exact on this network with sponsored fees", async () => {
  const f = createLeashFacilitator({ network: "testnet", signerSecret: Keypair.random().secret() });
  const s = await f.getSupported();
  expect(s.kinds).toEqual([{ x402Version: 2, scheme: "exact", network: net.caip2, extra: { areFeesSponsored: true } }]);
});

test("smart-account payments may cost up to 10 XLM in fees on testnet, but only 0.05 XLM on mainnet", () => {
  expect(smartAccountFeeCeiling("testnet")).toBe(100_000_000);
  expect(smartAccountFeeCeiling("mainnet")).toBe(500_000);
});
