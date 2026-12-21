// SPIKE (throwaway): can an agent's smart account pay over x402 on Stellar testnet,
// and does an on-chain spending limit stop it from overspending?
//
//  owner key  -> Default rule (full control of the wallet)
//  agent key  -> CallContract(token) rule + spending-limit policy (can only move that token, up to a daily cap)
//
// Usage:
//   node x402-smart-account.mjs                      # agent rule without a limit
//   SPEND_LIMIT_XLM=2.5 node x402-smart-account.mjs  # agent rule capped at 2.5 XLM/day, pays 1 XLM x3
import { Keypair, Networks, rpc, TransactionBuilder, BASE_FEE, Contract, nativeToScVal, Address, xdr, hash, authorizeEntry } from "@stellar/stellar-sdk";
import { Client as SmartAccountClient } from "smart-account-kit-bindings";
import { ExactStellarScheme as ClientScheme } from "@x402/stellar/exact/client";
import { ExactStellarScheme as FacilitatorScheme } from "@x402/stellar/exact/facilitator";
import { createEd25519Signer } from "@x402/stellar";
import crypto from "node:crypto";

const RPC = "https://soroban-testnet.stellar.org";
const PASS = Networks.TESTNET;
const ACCOUNT_WASM = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1"; // stellar-accounts v0.8.0
const ED25519_VERIFIER = "CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4";
const SPENDING_LIMIT_POLICY = "CC3CEYQAP6NPNFIYSWL5MVZRCPJZGWX4XO7WDEJOUVGO2FZX5OONYPA5";
const XLM_SAC = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const LEDGERS_PER_DAY = 17280;
const LIMIT = process.env.SPEND_LIMIT_XLM ? BigInt(Math.round(Number(process.env.SPEND_LIMIT_XLM) * 1e7)) : null;

const server = new rpc.Server(RPC);
const log = (...a) => console.log("•", ...a);

async function friendbot(pk) {
  const r = await fetch(`https://friendbot.stellar.org?addr=${pk}`);
  if (!r.ok) throw new Error(`friendbot ${r.status} ${await r.text()}`);
}
const signWith = (kp) => async (txXdr) => {
  const t = TransactionBuilder.fromXDR(txXdr, PASS);
  t.sign(kp);
  return { signedTxXdr: t.toXDR() };
};

// --- smart-account auth (stellar-accounts v0.8.0 "preimage-v1" digest) -----------------
const externalSigner = (kp) =>
  xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol("External"),
    xdr.ScVal.scvAddress(Address.fromString(ED25519_VERIFIER).toScAddress()),
    xdr.ScVal.scvBytes(kp.rawPublicKey()),
  ]);

function accountSignature(account, kp, ruleIds, signaturePayload) {
  const ids = xdr.ScVal.scvVec(ruleIds.map((i) => xdr.ScVal.scvU32(i)));
  const preimage = xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("account"), val: xdr.ScVal.scvAddress(Address.fromString(account).toScAddress()) }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("context_rule_ids"), val: ids }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("signature_payload"), val: xdr.ScVal.scvBytes(Buffer.from(signaturePayload)) }),
  ]);
  const sig = kp.sign(hash(preimage.toXDR()));
  return xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("context_rule_ids"), val: ids }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("signers"),
      val: xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: externalSigner(kp), val: xdr.ScVal.scvBytes(sig) })]),
    }),
  ]);
}

const accountAuthorizer = (account, kp, ruleIds) => (entry, _sign, validUntil, passphrase) =>
  authorizeEntry(entry, async (_pre, payload) => ({ signatureScVal: accountSignature(account, kp, ruleIds, payload) }), validUntil, passphrase);

// --- setup ------------------------------------------------------------------------------
const deployer = Keypair.random();
const merchant = Keypair.random();
const facilitatorKp = Keypair.random();
const ownerKey = Keypair.random(); // never funded, only signs for the wallet
const agentKey = Keypair.random(); // never funded, only signs for the wallet

log("funding deployer, merchant, facilitator via friendbot");
await Promise.all([deployer, merchant, facilitatorKp].map((k) => friendbot(k.publicKey())));

log("deploying smart account (owner key on Default rule)");
const deployTx = await SmartAccountClient.deploy(
  { signers: [{ tag: "External", values: [ED25519_VERIFIER, ownerKey.rawPublicKey()] }], policies: new Map() },
  { networkPassphrase: PASS, rpcUrl: RPC, wasmHash: ACCOUNT_WASM, publicKey: deployer.publicKey(), salt: crypto.randomBytes(32), timeoutInSeconds: 60 }
);
const deployed = await deployTx.signAndSend({ signTransaction: signWith(deployer) });
const wallet = deployed.result.options.contractId;
log("smart account:", wallet);

const walletClient = new SmartAccountClient({
  contractId: wallet,
  networkPassphrase: PASS,
  rpcUrl: RPC,
  publicKey: deployer.publicKey(),
  signTransaction: signWith(deployer),
});

log("owner adds agent rule: CallContract(XLM SAC)", LIMIT ? `+ spending limit ${Number(LIMIT) / 1e7} XLM/day` : "(no limit)");
const policies = LIMIT
  ? new Map([[SPENDING_LIMIT_POLICY, xdr.ScVal.scvMap([
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("period_ledgers"), val: xdr.ScVal.scvU32(LEDGERS_PER_DAY) }),
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("spending_limit"), val: nativeToScVal(LIMIT, { type: "i128" }) }),
    ])]])
  : new Map();
const addRule = await walletClient.add_context_rule({
  context_type: { tag: "CallContract", values: [XLM_SAC] },
  name: "agent",
  valid_until: null,
  signers: [{ tag: "External", values: [ED25519_VERIFIER, agentKey.rawPublicKey()] }],
  policies,
});
const { sequence } = await server.getLatestLedger();
await addRule.signAuthEntries({ address: wallet, authorizeEntry: accountAuthorizer(wallet, ownerKey, [0]), expiration: sequence + 100 });
await addRule.simulate();
const added = await addRule.signAndSend();
const agentRuleId = added.result.id;
log("agent rule id:", agentRuleId, "tx:", added.sendTransactionResponse?.hash);

log("funding smart account with 50 XLM");
{
  const acct = await server.getAccount(deployer.publicKey());
  let tx = new TransactionBuilder(acct, { fee: BASE_FEE, networkPassphrase: PASS })
    .addOperation(new Contract(XLM_SAC).call("transfer",
      nativeToScVal(deployer.publicKey(), { type: "address" }),
      nativeToScVal(wallet, { type: "address" }),
      nativeToScVal(500_000_000n, { type: "i128" })))
    .setTimeout(60)
    .build();
  tx = await server.prepareTransaction(tx);
  tx.sign(deployer);
  const sent = await server.sendTransaction(tx);
  await server.pollTransaction(sent.hash, { attempts: 30 });
}

// --- x402: agent pays 1 XLM three times --------------------------------------------------
const requirements = {
  scheme: "exact",
  network: "stellar:testnet",
  payTo: merchant.publicKey(),
  asset: XLM_SAC,
  amount: "10000000", // 1 XLM
  maxTimeoutSeconds: 120,
  extra: { areFeesSponsored: true },
};
const facSigner = createEd25519Signer(facilitatorKp.secret(), "stellar:testnet");
const facilitator = new FacilitatorScheme([facSigner], { maxTransactionFeeStroops: 5_000_000 });
// LENIENT=1: our own facilitator ignores events emitted by known smart-account policy contracts
if (process.env.LENIENT) {
  const original = facilitator.validateSimulationEvents.bind(facilitator);
  const POLICY_IDS = new Set([SPENDING_LIMIT_POLICY]);
  facilitator.validateSimulationEvents = (events, ...rest) =>
    original(
      events.filter((d) => {
        const id = d.event?.contractId;
        if (!id) return true;
        return !POLICY_IDS.has(Address.fromScAddress(xdr.ScAddress.scAddressTypeContract(id)).toString());
      }),
      ...rest
    );
  log("facilitator: LENIENT (ignores spending-limit policy events)");
}
const client = new ClientScheme({
  address: wallet,
  signAuthEntry: async () => {
    throw new Error("not used for a C account");
  },
  authorizeEntry: accountAuthorizer(wallet, agentKey, [agentRuleId]),
});

for (const n of [1, 2, 3]) {
  log(`--- x402 payment #${n}: agent pays 1 XLM`);
  let partial;
  try {
    partial = await client.createPaymentPayload(2, requirements);
  } catch (e) {
    const m = String(e.message);
    log("BLOCKED at client simulation:", m.includes("3221") ? "SpendingLimitExceeded (#3221)" : m.slice(0, 300));
    continue;
  }
  const payload = { ...partial, accepted: requirements, resource: { url: "http://localhost/demo" } };
  const v = await facilitator.verify(payload, requirements);
  if (!v.isValid) {
    log("REJECTED by facilitator:", JSON.stringify(v));
    continue;
  }
  const s = await facilitator.settle(payload, requirements);
  if (!s.success) {
    log("SETTLE FAILED:", JSON.stringify(s));
    continue;
  }
  const h = await (await fetch(`https://horizon-testnet.stellar.org/transactions/${s.transaction}`)).json();
  log(`settled. fee ${Number(h.fee_charged) / 1e7} XLM  https://stellar.expert/explorer/testnet/tx/${s.transaction}`);
}
