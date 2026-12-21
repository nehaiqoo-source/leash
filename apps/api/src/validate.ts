import type { AttemptRecord, PaymentRecord } from "@leash/shared";

const isStr = (v: unknown): v is string => typeof v === "string";
const BASE_UNITS = /^\d{1,40}$/;
const HASH = /^[0-9a-f]{64}$/;
const NETWORKS = ["testnet", "mainnet"];
const OUTCOMES = ["paid", "blocked_sdk", "blocked_chain", "failed"];
const isTime = (v: unknown) => isStr(v) && !Number.isNaN(Date.parse(v));

export class BadRequest extends Error {}

function need(ok: boolean, what: string) {
  if (!ok) throw new BadRequest(`invalid ${what}`);
}

export function parsePayment(b: Record<string, unknown>): PaymentRecord {
  need(isStr(b.txHash) && HASH.test(b.txHash), "txHash");
  need(isStr(b.network) && NETWORKS.includes(b.network), "network");
  need(b.protocol === "x402" || b.protocol === "mpp", "protocol");
  need(isStr(b.payer) && isStr(b.payTo) && b.payTo.length > 0, "payer/payTo");
  need(isStr(b.token) && b.token.length > 0, "token");
  need(isStr(b.amount) && BASE_UNITS.test(b.amount), "amount");
  need(isStr(b.route), "route");
  need(b.facilitator === undefined || isStr(b.facilitator), "facilitator");
  need(isTime(b.createdAt), "createdAt");
  return b as unknown as PaymentRecord;
}

export function parseAttempt(b: Record<string, unknown>): AttemptRecord {
  need(isStr(b.agent) && b.agent.length > 0, "agent");
  need(isStr(b.network) && NETWORKS.includes(b.network), "network");
  need(isStr(b.url), "url");
  need(isStr(b.amount) && BASE_UNITS.test(b.amount), "amount");
  need(isStr(b.token), "token");
  need(isStr(b.outcome) && OUTCOMES.includes(b.outcome), "outcome");
  need(b.txHash === undefined || isStr(b.txHash), "txHash");
  need(b.reason === undefined || isStr(b.reason), "reason");
  need(isTime(b.createdAt), "createdAt");
  return b as unknown as AttemptRecord;
}

export interface AgentInput {
  address: string;
  network: string;
  token: string;
  ruleId: number;
  limit: string;
  label: string;
}

export function parseAgent(b: Record<string, unknown>): AgentInput {
  need(isStr(b.address) && /^C[A-Z2-7]{55}$/.test(b.address), "address");
  need(isStr(b.network) && NETWORKS.includes(b.network), "network");
  need(isStr(b.token) && b.token.length > 0, "token");
  need(Number.isInteger(b.ruleId) && (b.ruleId as number) >= 0, "ruleId");
  need(isStr(b.limit) && BASE_UNITS.test(b.limit), "limit");
  need(b.label === undefined || isStr(b.label), "label");
  return { ...(b as unknown as AgentInput), label: (b.label as string | undefined) ?? "" };
}
