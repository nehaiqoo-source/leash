import { expect, test } from "vitest";
import request from "supertest";
import { createDb } from "./db/client.ts";
import { createVercelApp } from "./vercel.ts";

test("the API answers under /api and confirms pending payments lazily, at most once per window", async () => {
  const db = await createDb({ memory: true });
  let confirms = 0;
  const app = createVercelApp(db, { writeToken: "t", network: "testnet", confirmEveryMs: 60_000, confirm: async () => void confirms++ });
  const res = await request(app).get("/api/payments");
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ payments: [] });
  await request(app).get("/api/payments");
  expect(confirms).toBe(1);
  expect((await request(app).get("/api/health")).body).toEqual({ ok: true, network: "testnet" });
});

test("a failing confirmation never breaks reads", async () => {
  const db = await createDb({ memory: true });
  const app = createVercelApp(db, { writeToken: "t", network: "testnet", confirm: async () => { throw new Error("rpc down"); } });
  expect((await request(app).get("/api/payments")).status).toBe(200);
});
