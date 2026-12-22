// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { WalletPage } from "./WalletPage.tsx";
import { saveWallet, loadWallet, type SavedWallet } from "../wallet/store.ts";

const actions = vi.hoisted(() => ({ createWallet: vi.fn(), changeLimit: vi.fn(), revokeAgent: vi.fn(), buyWeather: vi.fn(), attack: vi.fn() }));
vi.mock("../wallet/actions.ts", () => actions);

const S = "S" + "A".repeat(55);
const C = "C" + "A".repeat(55);
const ready: SavedWallet = { v: 1, network: "testnet", ownerSecret: S, funderSecret: S, limit: "2.5", address: C, agentSecret: S, ruleId: 1, ready: true, staleRules: [] };
const view = { agent: { address: C, network: "testnet", token: "XLM", ruleId: 1, limit: "25000000", label: "" }, budget: { token: "XLM", limit: "25000000", spent: "0", remaining: "25000000", periodLedgers: 17280 }, attempts: [] };

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(view)));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

test("creates a wallet with the chosen limit and then shows it", async () => {
  actions.createWallet.mockImplementation(async (_w: unknown, limit: string) => { const w = { ...ready, limit }; saveWallet(w); return w; });
  render(<WalletPage />);
  fireEvent.change(screen.getByLabelText(/Daily limit/), { target: { value: "5" } });
  fireEvent.click(screen.getByRole("button", { name: "Create wallet" }));
  expect(await screen.findByText("Today's budget")).toBeTruthy();
  expect(actions.createWallet.mock.calls[0][1]).toBe("5");
});

test("a bad limit is explained and nothing is created", () => {
  render(<WalletPage />);
  fireEvent.change(screen.getByLabelText(/Daily limit/), { target: { value: "0" } });
  fireEvent.click(screen.getByRole("button", { name: "Create wallet" }));
  expect(screen.getByRole("alert").textContent).toMatch(/limit/i);
  expect(actions.createWallet).not.toHaveBeenCalled();
});

test("a failed creation says why and can be continued", async () => {
  actions.createWallet.mockRejectedValue(new Error("friendbot 503"));
  render(<WalletPage />);
  fireEvent.click(screen.getByRole("button", { name: "Create wallet" }));
  expect((await screen.findByRole("alert")).textContent).toContain("friendbot 503");
  expect((screen.getByRole("button", { name: /Create wallet|Continue/ }) as HTMLButtonElement).disabled).toBe(false);
});

test("the visitor can attack the agent and sees what the contract said to each attack", async () => {
  saveWallet(ready);
  actions.attack.mockImplementation(async (_w: unknown, id: string) => {
    if (id === "add-key") throw new Error("network down");
    if (id === "raise-limit") return { refused: false };
    return { refused: true, code: 3221, reason: "SpendingLimitExceeded" };
  });
  render(<WalletPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Run 6 attacks" }));
  expect((await screen.findByText(/Pay out 1 XLM more than its daily limit of 2.5/)).closest("li")!.textContent).toMatch(/Refused.*over the daily limit.*#3221/);
  expect(screen.getByText(/Raise its own daily limit/).closest("li")!.textContent).toMatch(/Got through/);
  expect(screen.getByText(/Add its own key/).closest("li")!.textContent).toMatch(/No answer.*network down/);
  expect(screen.getByRole("status", { name: "Attack result" }).textContent).toMatch(/4 of 6 attacks refused/);
});

test("deleting the wallet from the browser needs a second click", async () => {
  saveWallet(ready);
  render(<WalletPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Delete from this browser" }));
  expect(loadWallet()).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Yes, delete it" }));
  expect(loadWallet()).toBeUndefined();
  expect(screen.getByRole("button", { name: "Create wallet" })).toBeTruthy();
});
