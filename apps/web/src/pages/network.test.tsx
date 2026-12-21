// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { NetworkPage } from "./NetworkPage.tsx";
import { HowWeDetect } from "./HowWeDetect.tsx";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const stats = (stale: boolean) => ({
  network: "testnet", stale, polledAt: "2026-12-21T15:00:00.000Z", knownAccounts: 3,
  totals: { count: 207, payers: 118, sellers: 20 },
  volume: [
    { token: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA", count: 191, amount: "25253975" },
    { token: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC", count: 15, amount: "81000006" },
  ],
  byFacilitator: [{ facilitator: "GC5O", name: "x402.org", protocol: "x402", count: 199 }],
  byDay: [{ day: "2026-12-21", count: 207 }],
});
const serve = (body: unknown) => vi.stubGlobal("fetch", vi.fn(async () => Response.json(body)));

test("shows detected totals, volume per token and the detection label", async () => {
  serve(stats(false));
  render(<NetworkPage network="testnet" />);
  const payments = (await screen.findByText("Payments")).parentElement!;
  expect(within(payments).getByText("207")).toBeTruthy();
  expect(screen.getByText("2.5253975 USDC")).toBeTruthy();
  expect(screen.getByText("8.1000006 XLM")).toBeTruthy();
  expect(screen.getByText(/Detected via 3 known accounts/)).toBeTruthy();
  expect(screen.queryByText(/stale/i)).toBeNull();
});

test("says the numbers are stale when the indexer could not reach the network", async () => {
  serve(stats(true));
  render(<NetworkPage network="testnet" />);
  expect(await screen.findByText(/Stale: the last update failed/)).toBeTruthy();
});

test("How we detect lists the known accounts", async () => {
  serve({ facilitators: [{ address: "GC5OLUZ4WANPN6VT7YGTK2SRMZG762KOVKJXHWIO4K57UBASO2FMNRET", network: "testnet", name: "x402.org", protocol: "x402" }] });
  render(<HowWeDetect />);
  expect(await screen.findByText("x402.org")).toBeTruthy();
  expect(screen.getByText("GC5OLUZ4WANPN6VT7YGTK2SRMZG762KOVKJXHWIO4K57UBASO2FMNRET")).toBeTruthy();
});
