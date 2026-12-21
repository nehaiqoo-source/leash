import { expect, test } from "vitest";
import { hasTrustline, USDC_ISSUER } from "./trustline.ts";

const usdcLine = { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: USDC_ISSUER, balance: "0.0000000" };
const native = { asset_type: "native", balance: "10000.0000000" };

test("a seller account can take USDC only with a USDC trustline from Circle's issuer", () => {
  expect(hasTrustline([native, usdcLine], "USDC", USDC_ISSUER)).toBe(true);
  expect(hasTrustline([native], "USDC", USDC_ISSUER)).toBe(false);
  expect(hasTrustline([native, { ...usdcLine, asset_issuer: "GOTHER" }], "USDC", USDC_ISSUER)).toBe(false);
});
