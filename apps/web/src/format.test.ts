import { describe, expect, test } from "vitest";
import { budgetSegments } from "./format.ts";

describe("budgetSegments", () => {
  test("uses only the newest payments that fit in what the budget has spent, oldest first", () => {
    // 6 payments today across rules, but this rule has spent 2 XLM + 1 stroop warm-up
    const paid = [10000000n, 10000000n, 10000000n, 10000000n, 10000000n, 10000000n];
    expect(budgetSegments(paid, 20000001n)).toEqual([1n, 10000000n, 10000000n]);
  });

  test("nothing spent draws nothing", () => {
    expect(budgetSegments([10000000n], 0n)).toEqual([]);
  });

  test("spend with no matching payments is one segment", () => {
    expect(budgetSegments([], 5000000n)).toEqual([5000000n]);
  });
});
