import { expect, test } from "vitest";
import { computeBudget } from "./budget.ts";

const base = { spending_limit: 25_000_000n, period_ledgers: 17280 };

test("only spending inside the rolling window counts", () => {
  const b = computeBudget(
    { ...base, spending_history: [{ amount: 10_000_000n, ledger_sequence: 1000 }, { amount: 10_000_000n, ledger_sequence: 20000 }] },
    20100,
  );
  expect(b).toEqual({ token: "", limit: 25_000_000n, spent: 10_000_000n, remaining: 15_000_000n, periodLedgers: 17280 });
});

test("an empty history leaves the whole limit", () => {
  expect(computeBudget({ ...base, spending_history: [] }, 500).remaining).toBe(25_000_000n);
});

test("after the window rolls past every entry, the full limit is back", () => {
  const b = computeBudget({ ...base, spending_history: [{ amount: 25_000_000n, ledger_sequence: 100 }] }, 100 + 17280);
  expect(b.spent).toBe(0n);
  expect(b.remaining).toBe(25_000_000n);
});

test("remaining never goes negative", () => {
  const b = computeBudget({ ...base, spending_history: [{ amount: 30_000_000n, ledger_sequence: 900 }] }, 1000);
  expect(b.remaining).toBe(0n);
});
