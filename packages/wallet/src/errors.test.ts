import { expect, test } from "vitest";
import { PaymentFailedError } from "./errors.ts";

test("a network fee above the facilitator's ceiling is explained in plain words", () => {
  const e = new PaymentFailedError("invalid_exact_stellar_payload_fee_exceeds_maximum");
  expect(e.message).toMatch(/network fee.*above the safety ceiling.*No money moved/i);
  expect(e.reason).toBe("invalid_exact_stellar_payload_fee_exceeds_maximum");
  expect(new PaymentFailedError("other").message).toContain("other");
});
