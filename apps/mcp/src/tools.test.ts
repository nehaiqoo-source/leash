import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test, vi } from "vitest";
import { BudgetExceededError, ChainRejectedError, PaymentFailedError, type Budget } from "@leash/wallet";
import { createTools, registerWithDashboard, type McpAgent } from "./tools.ts";

const HASH = "ab".repeat(32);
const budget: Budget = { token: "CDLZ", limit: 25000000n, spent: 20000000n, remaining: 5000000n, periodLedgers: 17280, resetsInLedgers: 0 };

function setup(over: Partial<McpAgent> = {}, fetchImpl?: typeof fetch) {
  const agent: McpAgent = {
    budget: vi.fn(async () => budget),
    fetch: vi.fn(async () => ({ response: new Response("33°C rain", { status: 200 }), payment: { amount: 10000000n, txHash: HASH } })),
    ...over,
  };
  const tools = createTools({ agent, token: "XLM", sellerUrl: "http://localhost:4021", fetch: fetchImpl });
  return { agent, tools };
}
const text = (r: { content: { text: string }[] }) => r.content[0].text;

describe("budget", () => {
  test("says what is left of the daily limit", async () => {
    const r = await setup().tools.budget();
    expect(text(r)).toBe("Budget: 0.5 of 2.5 XLM left today (spent 2)");
    expect(r.structuredContent).toEqual({ limit: "2.5", spent: "2", remaining: "0.5", token: "XLM" });
    expect(r.isError).toBeUndefined();
  });
});

describe("paid_fetch", () => {
  test("pays and returns the response with the tx", async () => {
    const { tools, agent } = setup();
    const r = await tools.paidFetch({ url: "http://localhost:4021/weather?city=Delhi" });
    expect(text(r)).toBe(`Paid 1 XLM (tx ${HASH}). Response: 33°C rain`);
    expect(r.structuredContent).toEqual({ paid: true, amount: "1", tx: HASH, status: 200 });
    expect(agent.fetch).toHaveBeenCalledWith("http://localhost:4021/weather?city=Delhi", { method: "GET", body: undefined });
  });

  test("truncates long responses to 4000 characters", async () => {
    const { tools } = setup({ fetch: async () => ({ response: new Response("x".repeat(5000)), payment: { amount: 10000000n, txHash: HASH } }) });
    const body = text(await tools.paidFetch({ url: "https://example.com/" })).split("Response: ")[1];
    expect(body).toHaveLength(4000 + "… (truncated)".length);
    expect(body.endsWith("… (truncated)")).toBe(true);
  });

  test("free responses say no payment was needed", async () => {
    const { tools } = setup({ fetch: async () => ({ response: new Response("hi") }) });
    const r = await tools.paidFetch({ url: "https://example.com/" });
    expect(text(r)).toBe("No payment needed. Response: hi");
    expect(r.structuredContent).toEqual({ paid: false, status: 200 });
  });

  test("over budget is an error the model can reason about", async () => {
    const { tools } = setup({ fetch: async () => { throw new BudgetExceededError(10000000n, 5000000n); } });
    const r = await tools.paidFetch({ url: "http://localhost:4021/weather?city=Pune" });
    expect(r.isError).toBe(true);
    expect(text(r)).toBe("Over budget: needs 1 XLM, 0.5 XLM left today. Ask the owner to raise the limit.");
  });

  test("a chain rejection says the on-chain limit blocked it", async () => {
    const { tools } = setup({ fetch: async () => { throw new ChainRejectedError("Error(Auth, InvalidAction)"); } });
    const r = await tools.paidFetch({ url: "http://localhost:4021/weather?city=Pune" });
    expect(r.isError).toBe(true);
    expect(text(r)).toBe("Payment blocked by the wallet's on-chain limit.");
  });

  test("other payment failures pass the reason through", async () => {
    const { tools } = setup({ fetch: async () => { throw new PaymentFailedError("settle failed"); } });
    const r = await tools.paidFetch({ url: "http://localhost:4021/weather" });
    expect(r.isError).toBe(true);
    expect(text(r)).toBe("Payment not accepted by the seller: settle failed");
  });

  test("rejects URLs that are not http(s) without calling the agent", async () => {
    for (const url of ["file:///etc/passwd", "ftp://example.com/x", "not a url"]) {
      const { tools, agent } = setup();
      const r = await tools.paidFetch({ url });
      expect(r.isError).toBe(true);
      expect(text(r)).toBe("Only http and https URLs can be fetched.");
      expect(agent.fetch).not.toHaveBeenCalled();
    }
  });

  test("POST passes the method and body", async () => {
    const { tools, agent } = setup();
    await tools.paidFetch({ url: "https://example.com/q", method: "POST", body: '{"a":1}' });
    expect(agent.fetch).toHaveBeenCalledWith("https://example.com/q", { method: "POST", body: '{"a":1}' });
  });
});

describe("list_services", () => {
  test("lists the seller's paid routes with full URLs and prices", async () => {
    const f = vi.fn(async () =>
      Response.json({ leash: 1, routes: [{ path: "/weather", method: "GET", price: "1", token: "XLM", description: "Weather for a city" }] }),
    ) as unknown as typeof fetch;
    const r = await setup({}, f).tools.listServices();
    expect(f).toHaveBeenCalledWith("http://localhost:4021/.well-known/leash.json");
    expect(text(r)).toBe("Paid services at http://localhost:4021:\n- GET http://localhost:4021/weather — 1 XLM per call. Weather for a city");
  });

  test("an unreachable seller is an error", async () => {
    const f = (async () => { throw new Error("ECONNREFUSED"); }) as unknown as typeof fetch;
    const r = await setup({}, f).tools.listServices();
    expect(r.isError).toBe(true);
    expect(text(r)).toBe("Could not reach the seller at http://localhost:4021: ECONNREFUSED");
  });
});

describe("registerWithDashboard", () => {
  const o = { address: "CB6R", network: "testnet", ruleId: 4, apiUrl: "http://localhost:4000", writeToken: "t" };

  test("upserts the agent and its current rule so the dashboard reads the right budget", async () => {
    const f = vi.fn(async () => new Response(null, { status: 201 })) as unknown as typeof fetch;
    expect(await registerWithDashboard({ ...o, budget, fetch: f })).toBe(true);
    expect(f).toHaveBeenCalledWith("http://localhost:4000/agents", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer t" },
      body: JSON.stringify({ address: "CB6R", network: "testnet", token: "CDLZ", ruleId: 4, limit: "25000000", label: "Claude (MCP)" }),
    });
  });

  test("a dashboard that is down does not stop the server", async () => {
    const f = (async () => { throw new Error("ECONNREFUSED"); }) as unknown as typeof fetch;
    expect(await registerWithDashboard({ ...o, budget, fetch: f })).toBe(false);
  });
});

test("the MCP server never reads the owner key", () => {
  const dir = import.meta.dirname;
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".ts") && !n.endsWith(".test.ts"))) {
    expect(readFileSync(join(dir, f), "utf8"), f).not.toMatch(/OWNER_SECRET|ownerSecret/);
  }
});
