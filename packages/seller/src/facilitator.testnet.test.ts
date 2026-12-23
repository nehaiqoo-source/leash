import { expect, test } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { ExactStellarScheme as ClientScheme } from "@x402/stellar/exact/client";
import { ExactStellarScheme as StockFacilitator } from "@x402/stellar/exact/facilitator";
import { createEd25519Signer } from "@x402/stellar";
import { accountAuthorizer, getNetwork } from "@leash/shared";
import { OwnerWallet } from "@leash/wallet";
import { fundedKeypair } from "../../shared/src/testing/testnet.ts";
import { createLeashFacilitator } from "./facilitator.ts";

const net = getNetwork("testnet");

test("a spending-limited wallet's payment passes the Leash facilitator and fails the stock one", async () => {
  const [funder, facilitatorKey] = await Promise.all([fundedKeypair(net), fundedKeypair(net)]);
  const agentKey = Keypair.random();
  const wallet = await OwnerWallet.create({ network: "testnet", ownerSecret: Keypair.random().secret(), funderSecret: funder.secret() });
  const { ruleId } = await wallet.addAgent({ agentPublicKey: agentKey.publicKey(), token: "XLM", dailyLimit: "2.5" });
  await wallet.fund({ token: "XLM", amount: "5" });
  await wallet.warmUp({ token: "XLM", agentSecret: agentKey.secret(), ruleId });

  const requirements = {
    scheme: "exact", network: net.caip2, asset: net.tokens.XLM, amount: "10000000", payTo: funder.publicKey(),
    maxTimeoutSeconds: 60, extra: { areFeesSponsored: true },
  };
  const client = new ClientScheme(
    {
      address: wallet.address,
      signAuthEntry: async () => { throw new Error("unused for C accounts"); },
      authorizeEntry: accountAuthorizer(wallet.address, agentKey, [ruleId], net) as never,
    },
    { url: net.rpcUrl },
  );
  const partial = await client.createPaymentPayload(2, requirements as never);
  const payload = { ...partial, accepted: requirements, resource: { url: "https://example.test/weather" } } as never;

  // The stock facilitator (fee ceiling raised so the event check is what it trips on).
  const stock = new StockFacilitator([createEd25519Signer(facilitatorKey.secret(), net.caip2)], { maxTransactionFeeStroops: 500_000_000 });
  const rejected = await stock.verify(payload, requirements as never);
  expect(rejected.isValid).toBe(false);
  expect(rejected.invalidReason).toBe("invalid_exact_stellar_payload_event_not_transfer");

  const leash = createLeashFacilitator({ network: "testnet", signerSecret: facilitatorKey.secret() });
  const verified = await leash.verify(payload, requirements as never);
  expect(verified).toMatchObject({ isValid: true, payer: wallet.address });
  const settled = await leash.settle(payload, requirements as never);
  expect(settled).toMatchObject({ success: true, payer: wallet.address });
  expect(settled.transaction).toMatch(/^[0-9a-f]{64}$/);
  console.log(`settled ${net.explorerTx(settled.transaction)}`);
});
