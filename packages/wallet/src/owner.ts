import { Keypair, contract, rpc } from "@stellar/stellar-sdk";
import { Client as SmartAccountClient } from "smart-account-kit-bindings";
import {
  accountAuthorizer,
  getNetwork,
  resolveToken,
  toBaseUnits,
  type NetworkConfig,
  type NetworkName,
} from "@leash/shared";
import { spendingLimitParams } from "./policy.ts";
import { transfer } from "./token.ts";

const DEFAULT_RULE = 0;

/**
 * The human side of a Leash wallet. The owner key sits on the Default rule (full control) and is
 * never needed by the agent or any server. `funder` is a funded G account that pays network fees.
 */
export class OwnerWallet {
  private constructor(
    readonly address: string,
    readonly net: NetworkConfig,
    private readonly owner: Keypair,
    private readonly funder: Keypair,
  ) {}

  static async create(o: { network: NetworkName; ownerSecret: string; funderSecret: string }): Promise<OwnerWallet> {
    const net = getNetwork(o.network);
    const owner = Keypair.fromSecret(o.ownerSecret);
    const funder = Keypair.fromSecret(o.funderSecret);
    const deployTx = await SmartAccountClient.deploy(
      { signers: [{ tag: "External", values: [net.contracts.ed25519Verifier, owner.rawPublicKey()] }], policies: new Map() },
      {
        networkPassphrase: net.passphrase,
        rpcUrl: net.rpcUrl,
        wasmHash: net.contracts.accountWasmHash,
        publicKey: funder.publicKey(),
        salt: crypto.getRandomValues(new Uint8Array(32)),
        timeoutInSeconds: 60,
      },
    );
    const sent = await deployTx.signAndSend({ signTransaction: contract.basicNodeSigner(funder, net.passphrase).signTransaction });
    return new OwnerWallet(sent.result.options.contractId, net, owner, funder);
  }

  static load(o: { network: NetworkName; address: string; ownerSecret: string; funderSecret: string }): OwnerWallet {
    return new OwnerWallet(o.address, getNetwork(o.network), Keypair.fromSecret(o.ownerSecret), Keypair.fromSecret(o.funderSecret));
  }

  /** Give `agentPublicKey` its own rule: may only call `token`, capped at `dailyLimit` per day on-chain. */
  async addAgent(o: { agentPublicKey: string; token: string; dailyLimit: string }): Promise<{ ruleId: number; txHash: string }> {
    const { contractId } = resolveToken(this.net, o.token);
    const agent = Keypair.fromPublicKey(o.agentPublicKey);
    const tx = await this.client().add_context_rule({
      context_type: { tag: "CallContract", values: [contractId] },
      name: `agent-${o.agentPublicKey.slice(0, 6)}`,
      valid_until: null,
      signers: [{ tag: "External", values: [this.net.contracts.ed25519Verifier, agent.rawPublicKey()] }],
      policies: new Map([[this.net.contracts.spendingLimitPolicy, spendingLimitParams(toBaseUnits(o.dailyLimit))]]),
    });
    const sent = await this.sendAsOwner(tx);
    return { ruleId: sent.result.id, txHash: sent.sendTransactionResponse?.hash ?? "" };
  }

  /** Take an agent's rule away: its key can no longer move anything, whatever budget it had left. */
  async removeAgent(ruleId: number): Promise<{ txHash: string }> {
    if (ruleId === DEFAULT_RULE) throw new Error("rule 0 is the owner's own rule");
    const sent = await this.sendAsOwner(await this.client().remove_context_rule({ context_rule_id: ruleId }));
    return { txHash: sent.sendTransactionResponse?.hash ?? "" };
  }

  private client(): SmartAccountClient {
    return new SmartAccountClient({
      contractId: this.address,
      networkPassphrase: this.net.passphrase,
      rpcUrl: this.net.rpcUrl,
      publicKey: this.funder.publicKey(),
      signTransaction: contract.basicNodeSigner(this.funder, this.net.passphrase).signTransaction,
    });
  }

  private async sendAsOwner<T>(tx: contract.AssembledTransaction<T>): Promise<contract.SentTransaction<T>> {
    const { sequence } = await new rpc.Server(this.net.rpcUrl).getLatestLedger();
    await tx.signAuthEntries({
      address: this.address,
      authorizeEntry: accountAuthorizer(this.address, this.owner, [DEFAULT_RULE], this.net) as never,
      expiration: sequence + 60,
    });
    await tx.simulate();
    return tx.signAndSend();
  }

  /** Move `amount` of `token` from the funder into the wallet. */
  fund(o: { token: string; amount: string }): Promise<string> {
    return transfer(this.net, {
      token: resolveToken(this.net, o.token).contractId,
      from: this.funder.publicKey(),
      to: this.address,
      amount: toBaseUnits(o.amount),
      source: this.funder,
    });
  }

  /**
   * One 1-stroop payment through the agent rule. Pays the one-time storage cost (policy history,
   * nonces) so later x402 payments fit the facilitator's fee ceiling (spike: 0.15–0.32 XLM first, ~0.03 after).
   */
  warmUp(o: { token: string; agentSecret: string; ruleId: number }): Promise<string> {
    return transfer(this.net, {
      token: resolveToken(this.net, o.token).contractId,
      from: this.address,
      to: this.funder.publicKey(),
      amount: 1n,
      source: this.funder,
      authorize: accountAuthorizer(this.address, Keypair.fromSecret(o.agentSecret), [o.ruleId], this.net),
    });
  }
}
