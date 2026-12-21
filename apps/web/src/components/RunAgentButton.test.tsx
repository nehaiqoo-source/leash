// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RunAgentButton } from "./RunAgentButton.tsx";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("runs the agent and shows what happened, with the explorer link", async () => {
  const fetch = vi.fn(async () => Response.json({ outcome: "paid", txHash: "ab".repeat(32), message: "Paid 1 XLM for the weather in Delhi: 33°C, rain." }));
  vi.stubGlobal("fetch", fetch);
  render(<RunAgentButton network="testnet" />);
  fireEvent.click(screen.getByRole("button", { name: "Run the agent" }));
  expect(await screen.findByText("Paid 1 XLM for the weather in Delhi: 33°C, rain.")).toBeTruthy();
  expect(fetch).toHaveBeenCalledWith("/api/run-agent", { method: "POST" });
  expect(screen.getByRole("link").getAttribute("href")).toBe(`https://stellar.expert/explorer/testnet/tx/${"ab".repeat(32)}`);
});

test("shows the throttle message from a 429", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ outcome: "failed", message: "The agent runs at most once every 10 seconds. Try again in a moment." }, { status: 429 })));
  render(<RunAgentButton network="testnet" />);
  fireEvent.click(screen.getByRole("button", { name: "Run the agent" }));
  expect(await screen.findByText(/at most once every 10 seconds/)).toBeTruthy();
});
