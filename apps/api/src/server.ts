// Local API: PGlite in ./.pglite unless DATABASE_URL is set. Confirms reported payments every 5 s and indexes the
// network (known facilitator accounts on Horizon) every 15 s.
import { getNetwork, type NetworkName } from "@leash/shared";
import { createApp } from "./app.ts";
import { confirmPending } from "./confirm.ts";
import { createDb } from "./db/client.ts";
import { horizonOps, pollNetwork } from "./indexer/poll.ts";
import { PUBLISHED, readLocalFacilitators, seedFacilitators } from "./indexer/seed-facilitators.ts";

const network = (process.env.NETWORK ?? "testnet") as NetworkName;
const writeToken = process.env.WRITE_TOKEN ?? "";
if (!writeToken) throw new Error("Set WRITE_TOKEN in .env (npm run setup creates one)");
const port = Number(process.env.API_PORT ?? new URL(process.env.API_URL ?? "http://localhost:4000").port ?? 4000);

const db = await createDb();
const net = getNetwork(network);
setInterval(() => void confirmPending(db, net).catch((e) => console.warn("[api] confirm:", e.message)), 5000);
await seedFacilitators(db, [...PUBLISHED, ...readLocalFacilitators()]);
const poll = () => void pollNetwork(db, net, horizonOps(net.horizonUrl), { minIntervalMs: 15_000 });
poll();
setInterval(poll, 15_000);
createApp(db, { writeToken, network, demo: { agent: process.env.WALLET_ADDRESS, seller: process.env.SELLER_ADDRESS } }).listen(port, () => console.log(`[api] http://localhost:${port} (${network})`));
