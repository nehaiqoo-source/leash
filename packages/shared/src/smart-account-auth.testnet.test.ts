import { expect, test } from "vitest";
import crypto from "node:crypto";
import { Keypair, rpc } from "@stellar/stellar-sdk";
import { Client as SmartAccountClient } from "smart-account-kit-bindings";
import { accountAuthorizer } from "./smart-account-auth.ts";
import { getNetwork } from "./networks.ts";
import { fundedKeypair, signWith } from "./testing/testnet.ts";

const net = getNetwork("testnet");

test("owner key signs add_context_rule for a freshly deployed smart account", async () => {
  const deployer = await fundedKeypair(net);
  const owner = Keypair.random();
  const agent = Keypair.random();

  const deployTx = await SmartAccountClient.deploy(
    { signers: [{ tag: "External", values: [net.contracts.ed25519Verifier, owner.rawPublicKey()] }], policies: new Map() },
    {
      networkPassphrase: net.passphrase,
      rpcUrl: net.rpcUrl,
      wasmHash: net.contracts.accountWasmHash,
      publicKey: deployer.publicKey(),
      salt: crypto.randomBytes(32),
      timeoutInSeconds: 60,
    },
  );
  const deployed = await deployTx.signAndSend({ signTransaction: signWith(deployer, net) });
  const wallet = deployed.result.options.contractId;
  expect(wallet).toMatch(/^C/);

  const client = new SmartAccountClient({
    contractId: wallet,
    networkPassphrase: net.passphrase,
    rpcUrl: net.rpcUrl,
    publicKey: deployer.publicKey(),
    signTransaction: signWith(deployer, net),
  });
  const tx = await client.add_context_rule({
    context_type: { tag: "CallContract", values: [net.tokens.XLM] },
    name: "agent",
    valid_until: null,
    signers: [{ tag: "External", values: [net.contracts.ed25519Verifier, agent.rawPublicKey()] }],
    policies: new Map(),
  });
  const { sequence } = await new rpc.Server(net.rpcUrl).getLatestLedger();
  await tx.signAuthEntries({ address: wallet, authorizeEntry: accountAuthorizer(wallet, owner, [0], net), expiration: sequence + 100 });
  await tx.simulate();
  const sent = await tx.signAndSend();
  expect(sent.result.id).toBe(1);

  // a key that is not on the Default rule cannot do the same
  const tx2 = await client.add_context_rule({
    context_type: { tag: "CallContract", values: [net.tokens.XLM] },
    name: "intruder",
    valid_until: null,
    signers: [{ tag: "External", values: [net.contracts.ed25519Verifier, Keypair.random().rawPublicKey()] }],
    policies: new Map(),
  });
  await tx2.signAuthEntries({ address: wallet, authorizeEntry: accountAuthorizer(wallet, agent, [0], net), expiration: sequence + 100 });
  await expect(tx2.simulate().then(() => tx2.signAndSend())).rejects.toThrow();
});
