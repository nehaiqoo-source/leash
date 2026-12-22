import { boolean, integer, numeric, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

const amount = (name: string) => numeric(name, { precision: 40, scale: 0, mode: "string" });
const at = (name: string) => timestamp(name, { withTimezone: true, mode: "string" });

export const payments = pgTable("payments", {
  txHash: text("tx_hash").primaryKey(),
  network: text("network").notNull(),
  protocol: text("protocol").notNull(),
  payer: text("payer").notNull(),
  payTo: text("pay_to").notNull(),
  token: text("token").notNull(),
  amount: amount("amount").notNull(),
  route: text("route").notNull(),
  facilitator: text("facilitator"),
  /** 'own' (reported by a Leash seller) or 'detected' (found by the network indexer) */
  source: text("source").notNull().default("own"),
  confirmed: boolean("confirmed").notNull().default(false),
  createdAt: at("created_at").notNull(),
});

export const attempts = pgTable("attempts", {
  id: serial("id").primaryKey(),
  agent: text("agent").notNull(),
  network: text("network").notNull(),
  url: text("url").notNull(),
  amount: amount("amount").notNull(),
  token: text("token").notNull(),
  outcome: text("outcome").notNull(),
  txHash: text("tx_hash"),
  reason: text("reason"),
  createdAt: at("created_at").notNull(),
});

export const agents = pgTable("agents", {
  address: text("address").primaryKey(),
  network: text("network").notNull(),
  token: text("token").notNull(),
  ruleId: integer("rule_id").notNull(),
  limit: amount("limit").notNull(),
  label: text("label").notNull().default(""),
  /** The agent's public key, read from the chain: set for wallets that report with signatures (made on the site). */
  signer: text("signer"),
});

export const facilitators = pgTable("facilitators", {
  address: text("address").primaryKey(),
  network: text("network").notNull(),
  name: text("name").notNull(),
  protocol: text("protocol").notNull(),
});

export const cursor = pgTable("cursor", {
  network: text("network").primaryKey(),
  ledger: integer("ledger").notNull(),
  polledAt: at("polled_at").notNull(),
  /** true when the last poll failed: the network view shows the stored numbers, marked stale. */
  stale: boolean("stale").notNull().default(false),
});

/** Where the indexer stopped in each facilitator account's Horizon operations (a paging token). */
export const facilitatorCursors = pgTable("facilitator_cursors", {
  address: text("address").primaryKey(),
  pagingToken: text("paging_token").notNull(),
});

export const schema = { payments, attempts, agents, facilitators, cursor, facilitatorCursors };

/** Idempotent DDL run on start (kept in step with the tables above). */
export const DDL = [
  `CREATE TABLE IF NOT EXISTS payments (tx_hash text PRIMARY KEY, network text NOT NULL, protocol text NOT NULL, payer text NOT NULL, pay_to text NOT NULL, token text NOT NULL, amount numeric(40,0) NOT NULL, route text NOT NULL, facilitator text, source text NOT NULL DEFAULT 'own', confirmed boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS payments_pay_to ON payments (pay_to, created_at)`,
  `CREATE TABLE IF NOT EXISTS attempts (id serial PRIMARY KEY, agent text NOT NULL, network text NOT NULL, url text NOT NULL, amount numeric(40,0) NOT NULL, token text NOT NULL, outcome text NOT NULL, tx_hash text, reason text, created_at timestamptz NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS attempts_agent ON attempts (agent, id)`,
  `CREATE TABLE IF NOT EXISTS agents (address text PRIMARY KEY, network text NOT NULL, token text NOT NULL, rule_id integer NOT NULL, "limit" numeric(40,0) NOT NULL, label text NOT NULL DEFAULT '')`,
  `ALTER TABLE agents ADD COLUMN IF NOT EXISTS signer text`,
  `CREATE TABLE IF NOT EXISTS facilitators (address text PRIMARY KEY, network text NOT NULL, name text NOT NULL, protocol text NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS cursor (network text PRIMARY KEY, ledger integer NOT NULL, polled_at timestamptz NOT NULL)`,
  `ALTER TABLE cursor ADD COLUMN IF NOT EXISTS stale boolean NOT NULL DEFAULT false`,
  `CREATE TABLE IF NOT EXISTS facilitator_cursors (address text PRIMARY KEY, paging_token text NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS payments_network ON payments (network, created_at)`,
  `CREATE TABLE IF NOT EXISTS run_lock (id text PRIMARY KEY, at timestamptz NOT NULL)`,
];
