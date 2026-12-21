// @vitest-environment jsdom
import { afterEach, describe, expect, test } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { BudgetBar } from "./BudgetBar.tsx";
import { PaymentLog, type Attempt } from "./PaymentLog.tsx";
import { TxLink } from "./TxLink.tsx";
import { ProtocolSplit } from "./ProtocolSplit.tsx";

afterEach(cleanup);

const HASH = "59ee".padEnd(64, "a");
const attempt = (over: Partial<Attempt>): Attempt => ({
  id: 1, agent: "CB7Q", network: "testnet", url: "http://localhost:4021/weather?city=Delhi", amount: "10000000",
  token: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC", outcome: "paid", txHash: HASH, reason: null,
  createdAt: "2026-12-24T12:01:00.000Z", ...over,
});

describe("BudgetBar", () => {
  test("shows spent of limit and the percentage used", () => {
    render(<BudgetBar limit={25000000n} spent={20000000n} token="XLM" />);
    expect(screen.getByText("2 / 2.5 XLM")).toBeTruthy();
    expect(screen.getByText("80%")).toBeTruthy();
    expect(screen.getByRole("meter").getAttribute("aria-valuenow")).toBe("80");
  });
});

describe("PaymentLog", () => {
  test("labels blocked attempts by who blocked them", () => {
    render(
      <PaymentLog
        attempts={[
          attempt({ id: 3, outcome: "blocked_chain", txHash: null, reason: "Error(Auth, InvalidAction)" }),
          attempt({ id: 2, outcome: "blocked_sdk", txHash: null, reason: "needs 1, 0.5 left" }),
        ]}
      />,
    );
    expect(screen.getByText("BLOCKED 1 XLM (over budget, by chain)")).toBeTruthy();
    expect(screen.getByText("BLOCKED 1 XLM (over budget)")).toBeTruthy();
  });

  test("paid rows show the amount, the route and an explorer link", () => {
    render(<PaymentLog attempts={[attempt({})]} />);
    expect(screen.getByText("paid 1 XLM")).toBeTruthy();
    expect(screen.getByText("/weather")).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("href")).toBe(`https://stellar.expert/explorer/testnet/tx/${HASH}`);
  });

  test("an empty log says how to make the first payment", () => {
    render(<PaymentLog attempts={[]} />);
    expect(screen.getByText(/No payments yet/)).toBeTruthy();
  });
});

describe("TxLink", () => {
  test("links testnet hashes to stellar.expert testnet", () => {
    render(<TxLink hash={HASH} network="testnet" />);
    expect(screen.getByRole("link").getAttribute("href")).toBe(`https://stellar.expert/explorer/testnet/tx/${HASH}`);
  });

  test("links mainnet hashes to the public explorer", () => {
    render(<TxLink hash={HASH} network="mainnet" />);
    expect(screen.getByRole("link").getAttribute("href")).toBe(`https://stellar.expert/explorer/public/tx/${HASH}`);
  });
});

describe("ProtocolSplit", () => {
  test("shows each protocol's share of revenue", () => {
    render(<ProtocolSplit byProtocol={{ x402: { count: 3, amount: "30000000" }, mpp: { count: 1, amount: "10000000" } }} token="XLM" />);
    expect(screen.getByText("x402 75%")).toBeTruthy();
    expect(screen.getByText("MPP 25%")).toBeTruthy();
  });
});

test("TxLink text shows only the first four characters of the hash", () => {
  render(<TxLink hash={HASH} network="testnet" />);
  expect(screen.getByRole("link").textContent).toBe("tx 59ee…");
  cleanup();
});
