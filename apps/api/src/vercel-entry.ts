// Bundled by scripts/vercel-build.ts into the /api Vercel function. Needs DATABASE_URL (Neon) and WRITE_TOKEN.
import type { IncomingMessage, ServerResponse } from "node:http";
import type { NetworkName } from "@leash/shared";
import { createDb } from "./db/client.ts";
import { createVercelApp } from "./vercel.ts";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set (add Neon from the Vercel Marketplace)");
if (!process.env.WRITE_TOKEN) throw new Error("WRITE_TOKEN is not set");

const app = createVercelApp(await createDb(), {
  writeToken: process.env.WRITE_TOKEN,
  network: (process.env.NETWORK ?? "testnet") as NetworkName,
  demo: { agent: process.env.DEMO_AGENT, seller: process.env.DEMO_SELLER },
});

export default function handler(req: IncomingMessage, res: ServerResponse) {
  app(req as never, res as never);
}
