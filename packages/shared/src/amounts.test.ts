import { describe, expect, test } from "vitest";
import { fromBaseUnits, toBaseUnits } from "./amounts.ts";

describe("toBaseUnits", () => {
  test("converts human amounts to 7-decimal base units exactly", () => {
    expect(toBaseUnits("0.01")).toBe(100000n);
    expect(toBaseUnits("1")).toBe(10000000n);
    expect(toBaseUnits("0.0000001")).toBe(1n);
    expect(toBaseUnits("2.5")).toBe(25000000n);
  });

  test.each(["0.00000001", "-1", "abc", "", "1.", ".5", "1e3", " 1"])("rejects %j", (bad) => {
    expect(() => toBaseUnits(bad)).toThrow();
  });
});

describe("fromBaseUnits", () => {
  test("formats base units without trailing zeros", () => {
    expect(fromBaseUnits(15000000n)).toBe("1.5");
    expect(fromBaseUnits(1n)).toBe("0.0000001");
    expect(fromBaseUnits(0n)).toBe("0");
    expect(fromBaseUnits(10000000n)).toBe("1");
  });

  test("round-trips", () => {
    for (const s of ["0.01", "123.4567891", "0.0000001", "5"]) {
      expect(fromBaseUnits(toBaseUnits(s))).toBe(s);
    }
  });
});
