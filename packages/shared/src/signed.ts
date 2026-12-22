// Messages an agent signs with its own key, so the API can accept reports from wallets it did not create without
// handing out a write token. The key itself never leaves the browser or the MCP process.
import { Keypair } from "@stellar/stellar-sdk";
import type { Reporter } from "./reporter.ts";

export type MessageKind = "register" | "attempt";
export interface SignedMessage {
  /** The exact JSON text that was signed. */
  payload: string;
  /** Hex ed25519 signature. */
  signature: string;
}

/** The kind is part of what is signed, so one message can never be replayed as another. */
const bytes = (kind: MessageKind, payload: string) => new TextEncoder().encode(`leash:v1:${kind}:${payload}`);
const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

export function signMessage(kind: MessageKind, body: object, secret: string): SignedMessage {
  const payload = JSON.stringify(body);
  return { payload, signature: toHex(Keypair.fromSecret(secret).sign(bytes(kind, payload) as never)) };
}

/** The signed body, or undefined when the signature is not `publicKey`'s for this kind and content. */
export function verifyMessage(kind: MessageKind, m: SignedMessage, publicKey: string): Record<string, unknown> | undefined {
  try {
    if (!/^[0-9a-f]{128}$/.test(m.signature)) return undefined;
    const signature = Uint8Array.from(m.signature.match(/../g)!, (h) => parseInt(h, 16));
    if (!Keypair.fromPublicKey(publicKey).verify(bytes(kind, m.payload) as never, signature as never)) return undefined;
    return JSON.parse(m.payload) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

/** Reports an agent's attempts signed with its key. Like every Reporter, it never breaks a payment. */
export function signedReporter(apiUrl: string, agentSecret: string): Reporter {
  return {
    payment: async () => {},
    attempt: async (a) => {
      try {
        const res = await fetch(`${apiUrl.replace(/\/+$/, "")}/wallets/attempts`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(signMessage("attempt", { ...a, ...(a.reason && { reason: a.reason.slice(0, 500) }) }, agentSecret)),
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) console.warn(`[leash] report failed: HTTP ${res.status}`);
      } catch (err) {
        console.warn(`[leash] report failed: ${(err as Error).message}`);
      }
    },
  };
}
