import { afterAll, expect, test } from "vitest";
import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Keypair, rpc } from "@stellar/stellar-sdk";
import { getNetwork, type PaymentRecord } from "@leash/shared";
import { Agent, BudgetExceededError, ChainRejectedError, OwnerWallet } from "@leash/wallet";
import { fundedKeypair } from "../../shared/src/testing/testnet.ts";
import { createLeashFacilitator } from "./facilitator.ts";
import { paid } from "./paid.ts";

const net = getNetwork("testnet");
let server: Server | undefined;
afterAll(() => server?.close());

test("agent pays twice, its SDK refuses the third, the chain refuses a forced fourth", async () => {
  const [funder, facilitatorKey, seller] = await Promise.all([fundedKeypair(net), fundedKeypair(net), fundedKeypair(net)]);
  const agentKey = Keypair.random();
  const wallet = await OwnerWallet.create({ network: "testnet", ownerSecret: Keypair.random().secret(), funderSecret: funder.secret() });
  const { ruleId } = await wallet.addAgent({ agentPublicKey: agentKey.publicKey(), token: "XLM", dailyLimit: "2.5" });
  await wallet.fund({ token: "XLM", amount: "5" });
  await wallet.warmUp({ token: "XLM", agentSecret: agentKey.secret(), ruleId });

  const payments: PaymentRecord[] = [];
  const app = express();
  app.get(
    "/weather",
    paid({
      network: "testnet", price: "1", token: "XLM", payTo: seller.publicKey(),
      facilitator: createLeashFacilitator({ network: "testnet", signerSecret: facilitatorKey.secret() }),
      reporter: { payment: async (p) => void payments.push(p), attempt: async () => {} },
    }),
    (_req, res) => res.json({ forecast: "sunny" }),
  );
  server = app.listen(0);
  await new Promise((r) => server!.once("listening", r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/weather`;

  const agent = Agent.connect({ network: "testnet", address: wallet.address, agentSecret: agentKey.secret(), ruleId, token: "XLM" });
  const first = await agent.fetch(url);
  expect(await first.response.json()).toEqual({ forecast: "sunny" });
  const second = await agent.fetch(url);
  expect(second.response.status).toBe(200);
  await expect(agent.fetch(url)).rejects.toBeInstanceOf(BudgetExceededError);
  await expect(agent.fetch(url, undefined, { skipBudgetCheck: true })).rejects.toBeInstanceOf(ChainRejectedError);

  const hashes = [first.payment!.txHash, second.payment!.txHash];
  expect(payments.map((p) => p.txHash)).toEqual(hashes);
  const server_ = new rpc.Server(net.rpcUrl);
  for (const h of hashes) expect((await server_.getTransaction(h)).status).toBe("SUCCESS");
});
