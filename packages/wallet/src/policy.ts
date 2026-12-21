import { nativeToScVal, xdr } from "@stellar/stellar-sdk";

export const LEDGERS_PER_DAY = 17280;

/** Install params for the OpenZeppelin spending-limit policy: { period_ledgers: u32, spending_limit: i128 }. */
export function spendingLimitParams(limit: bigint, periodLedgers = LEDGERS_PER_DAY): xdr.ScVal {
  return xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("period_ledgers"), val: xdr.ScVal.scvU32(periodLedgers) }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("spending_limit"), val: nativeToScVal(limit, { type: "i128" }) }),
  ]);
}
