// Demo seller: GET /weather?city= costs 1 XLM (x402 or MPP). Run: tsx apps/demo/src/seller.ts
import express from "express";
import { fileURLToPath } from "node:url";
import { httpReporter, noopReporter, type NetworkName, type Reporter } from "@leash/shared";
import { createLeashFacilitator, paid, wellKnown } from "@leash/seller";
import { need, readEnvFile, type Env } from "./env.ts";
import { weatherFor } from "./weather.ts";

export const PRICE = "1";

export function createSellerApp(env: Env, reporter: Reporter = noopReporter): express.Express {
  need(env, "SELLER_ADDRESS", "FACILITATOR_SECRET", "MPP_SECRET_KEY");
  const network = (env.NETWORK || "testnet") as NetworkName;
  const token = env.TOKEN || "XLM";
  const app = express();
  app.get("/.well-known/leash.json", wellKnown([{ path: "/weather", method: "GET", price: PRICE, token, description: "Weather for a city" }]));
  app.get(
    "/weather",
    paid({
      network, price: PRICE, token, payTo: env.SELLER_ADDRESS, description: "Weather for a city",
      facilitator: createLeashFacilitator({ network, signerSecret: env.FACILITATOR_SECRET }),
      mpp: { secretKey: env.MPP_SECRET_KEY },
      reporter,
    }),
    (req, res) => {
      res.json(weatherFor(String(req.query.city ?? "Delhi")));
    },
  );
  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = { ...readEnvFile(), ...process.env } as Env;
  need(env, "API_URL", "WRITE_TOKEN", "SELLER_URL");
  const port = Number(new URL(env.SELLER_URL).port || 4021);
  createSellerApp(env, httpReporter(env.API_URL, env.WRITE_TOKEN)).listen(port, () => console.log(`[seller] ${env.SELLER_URL}/weather`));
}
