import { beforeEach, describe, expect, test, vi } from "vitest";
import express from "express";
import request from "supertest";
import { BudgetExceededError, ChainRejectedError, type Budget } from "@leash/wallet";
import { createDb, type Db } from "../db/client.ts";
import { runAgentRoutes, topUpRoute, type RunAgentDeps } from "./run-agent.ts";

const HASH = "c".repeat(64);
const budget: Budget = { token: "CDLZ", limit: 25000000n, spent: 25000000n, remaining: 0n, periodLedgers: 17280, resetsInLedgers: 2880 }; // 2880 × 5 s = 4 h

let db: Db;
beforeEach(async () => {
  db = await createDb({ memory: true });
});

function app(over: Partial<RunAgentDeps> = {}) {
  const deps: RunAgentDeps = {
    agent: {
      budget: vi.fn(async () => budget),
      fetch: vi.fn(async () => ({ response: Response.json({ city: "Delhi", tempC: 33, condition: "rain" }), payment: { amount: 10000000n, txHash: HASH } })),
    },
    sellerUrl: "http://seller.test/weather",
    random: () => 0,
    ...over,
  };
  return { deps, app: express().use(runAgentRoutes(db, deps)) };
}

describe("POST /run-agent", () => {
  test("always calls the configured seller, whatever the Host headers say", async () => {
    const { app: a, deps } = app();
    await request(a).post("/run-agent").set("X-Forwarded-Host", "evil.example").set("Host", "evil.example");
    expect(deps.agent.fetch).toHaveBeenCalledWith("http://seller.test/weather?city=Delhi");
  });

  test("a seller error with no payment is a failed run, not a paid one", async () => {
    const { app: a } = app({ agent: { budget: vi.fn(async () => budget), fetch: vi.fn(async () => ({ response: new Response("boom", { status: 500 }) })) } });
    const res = await request(a).post("/run-agent");
    expect(res.status).toBe(502);
    expect(res.body).toEqual({ outcome: "failed", message: "The run failed: the seller answered HTTP 500." });
  });

  test("an answer that asked for no payment is reported as free", async () => {
    const { app: a } = app({ agent: { budget: vi.fn(async () => budget), fetch: vi.fn(async () => ({ response: Response.json({ tempC: 30, condition: "sun" }) })) } });
    const res = await request(a).post("/run-agent");
    expect(res.body).toEqual({ outcome: "free", message: "The weather in Delhi: 30°C, sun (no payment was asked for)." });
  });

  test("pays for the weather in a random city and says so", async () => {
    const { app: a, deps } = app();
    const res = await request(a).post("/run-agent");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ outcome: "paid", txHash: HASH, message: "Paid 1 XLM for the weather in Delhi: 33°C, rain." });
    expect(deps.agent.fetch).toHaveBeenCalledWith("http://seller.test/weather?city=Delhi");
  });

  test("a second press within 10 seconds is 429 and makes no payment", async () => {
    const { app: a, deps } = app();
    expect((await request(a).post("/run-agent")).status).toBe(200);
    const second = await request(a).post("/run-agent");
    expect(second.status).toBe(429);
    expect(second.body.message).toBe("The agent runs at most once every 10 seconds. Try again in a moment.");
    expect(deps.agent.fetch).toHaveBeenCalledTimes(1);
  });

  test("over budget explains that the chain would block it too and when it resets", async () => {
    const { app: a } = app({
      agent: { budget: async () => budget, fetch: async () => { throw new BudgetExceededError(10000000n, 0n); } },
    });
    const res = await request(a).post("/run-agent");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ outcome: "blocked_sdk", message: "Daily budget used up — the chain would block this too. Resets in ~4h." });
  });

  test("a chain rejection is reported as blocked by the chain", async () => {
    const { app: a } = app({
      agent: { budget: async () => budget, fetch: async () => { throw new ChainRejectedError("Error(Auth, InvalidAction)"); } },
    });
    expect((await request(a).post("/run-agent")).body).toEqual({ outcome: "blocked_chain", message: "Blocked by the wallet's on-chain spending limit." });
  });

  test("any other failure is 502 with the reason", async () => {
    const { app: a } = app({ agent: { budget: async () => budget, fetch: async () => { throw new Error("seller down"); } } });
    const res = await request(a).post("/run-agent");
    expect(res.status).toBe(502);
    expect(res.body).toEqual({ outcome: "failed", message: "The run failed: seller down" });
  });
});

describe("POST /topup", () => {
  test("needs the write token", async () => {
    const topUp = vi.fn(async () => ({ toppedUp: false, balance: "50" }));
    const a = express().use(topUpRoute("secret", topUp));
    expect((await request(a).post("/topup")).status).toBe(401);
    expect((await request(a).post("/topup").set("Authorization", "Bearer nope")).status).toBe(401);
    expect(topUp).not.toHaveBeenCalled();
  });

  test("returns what the top-up did", async () => {
    const a = express().use(topUpRoute("secret", async () => ({ toppedUp: true, balance: "9012.5", txHash: HASH })));
    const res = await request(a).post("/topup").set("Authorization", "Bearer secret");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ toppedUp: true, balance: "9012.5", txHash: HASH });
  });
});
