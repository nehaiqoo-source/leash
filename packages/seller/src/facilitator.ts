// The Leash facilitator: the standard @x402/stellar "exact" facilitator with exactly two changes.
//  1. Simulation events from allowlisted smart-account policy contracts (the spending-limit policy)
//     are ignored. The stock facilitator rejects any non-transfer event (`event_not_transfer`), so it
//     cannot accept a payment from a wallet with an on-chain spending limit. Every other check runs.
//  2. Smart-account (C) payers get a higher fee ceiling than G payers (library default): see smartAccountFeeCeiling,
//     because __check_auth plus the policy cost more resources (spike: ~0.029 XLM after warm-up).
import { Address, Networks, Transaction, scValToNative, xdr } from "@stellar/stellar-sdk";
import { createEd25519Signer } from "@x402/stellar";
import { ExactStellarScheme } from "@x402/stellar/exact/facilitator";
import type { FacilitatorClient } from "@x402/core/http";
import { getNetwork, type NetworkName } from "@leash/shared";

export interface LeashFacilitatorOptions {
  network: NetworkName;
  /** Secret of the G account that submits (and pays fees for) settlements. */
  signerSecret: string;
  /** Contract ids whose events are not payment events. Default: the network's spending-limit policy. */
  policyAllowlist?: string[];
  maxFeeStroopsG?: number;
  maxFeeStroopsC?: number;
  rpcUrl?: string;
}

type SimEvent = { event?: { contractId?: unknown } };

function eventContract(d: SimEvent): string | undefined {
  const id = d.event?.contractId;
  if (!id) return undefined;
  return Address.fromScAddress(xdr.ScAddress.scAddressTypeContract(id as never)).toString();
}

/** Removes events emitted by allowlisted policy contracts; everything else is kept for the library to judge. */
export function filterPolicyEvents<T>(events: T[], allowlist: Set<string>): T[] {
  return events.filter((d) => {
    const contract = eventContract(d as SimEvent);
    return contract === undefined || !allowlist.has(contract);
  });
}

const PASSPHRASES: Record<string, string> = { "stellar:testnet": Networks.TESTNET, "stellar:pubnet": Networks.PUBLIC };

type Payload = { accepted?: { network?: string }; payload?: { transaction?: unknown } };

/** "C" when the transfer's `from` (arg 0) is a contract account; anything unreadable is "G" (stricter ceiling). */
export function payerKind(payload: Payload): "C" | "G" {
  try {
    const passphrase = PASSPHRASES[payload.accepted?.network ?? ""] ?? Networks.TESTNET;
    const tx = new Transaction(String(payload.payload?.transaction), passphrase);
    const op = tx.operations[0] as unknown as { func: { invokeContract: { args: xdr.ScVal[] } } };
    const from = scValToNative(op.func.invokeContract.args[0]);
    return typeof from === "string" && from.startsWith("C") ? "C" : "G";
  } catch {
    return "G";
  }
}

type Validate = (events: unknown[], ...rest: unknown[]) => unknown;

/** A stock ExactStellarScheme whose (private) validateSimulationEvents first drops allowlisted policy events. */
function policyAwareScheme(
  signers: ConstructorParameters<typeof ExactStellarScheme>[0],
  options: ConstructorParameters<typeof ExactStellarScheme>[1],
  allowlist: Set<string>,
): ExactStellarScheme {
  const scheme = new ExactStellarScheme(signers, options);
  const target = scheme as unknown as { validateSimulationEvents: Validate };
  if (typeof target.validateSimulationEvents !== "function") {
    throw new Error("@x402/stellar changed: validateSimulationEvents missing (pin 2.34.0)");
  }
  const original = target.validateSimulationEvents.bind(scheme);
  target.validateSimulationEvents = (events, ...rest) => original(filterPolicyEvents(events, allowlist), ...rest);
  return scheme;
}

/**
 * The most the facilitator pays in network fees for one smart-account payment, in stroops. 0.05 XLM is plenty at normal
 * rent. Testnet gets 50 XLM of free test money: on 22 Dec 2026 its stored state passed the target size and a payment
 * went from ~0.03 XLM to more than 10 within the day, then back. Mainnet stays strict, since there the fee is real money.
 */
export function smartAccountFeeCeiling(network: NetworkName): number {
  return network === "testnet" ? 500_000_000 : 500_000;
}

export function createLeashFacilitator(o: LeashFacilitatorOptions): FacilitatorClient {
  const net = getNetwork(o.network, o.rpcUrl ? { rpcUrl: o.rpcUrl } : {});
  const allowlist = new Set(o.policyAllowlist ?? [net.contracts.spendingLimitPolicy]);
  const signer = createEd25519Signer(o.signerSecret, net.caip2);
  const rpcConfig = { url: net.rpcUrl };
  const forG = policyAwareScheme([signer], { rpcConfig, maxTransactionFeeStroops: o.maxFeeStroopsG ?? 50_000 }, allowlist);
  const forC = policyAwareScheme([signer], { rpcConfig, maxTransactionFeeStroops: o.maxFeeStroopsC ?? smartAccountFeeCeiling(o.network) }, allowlist);
  const pick = (payload: Payload) => (payerKind(payload) === "C" ? forC : forG);

  return {
    verify: (payload, requirements) => pick(payload as Payload).verify(payload as never, requirements as never),
    settle: (payload, requirements) => pick(payload as Payload).settle(payload as never, requirements as never),
    getSupported: async () => ({
      kinds: [{ x402Version: 2, scheme: "exact", network: net.caip2, extra: { areFeesSponsored: true } }],
      extensions: [],
      signers: { [net.caip2]: [signer.address] },
    }),
  } as FacilitatorClient;
}
