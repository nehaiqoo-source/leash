import { fromBaseUnits } from "@leash/shared";

/** The SDK refused to sign: the price is above what the agent may still spend today. */
export class BudgetExceededError extends Error {
  constructor(
    readonly needed: bigint,
    readonly remaining: bigint,
  ) {
    super(`Over budget: needs ${fromBaseUnits(needed)}, ${fromBaseUnits(remaining)} left today`);
    this.name = "BudgetExceededError";
  }
}

/** The chain refused the payment: the wallet's on-chain spending limit (or rule) does not allow it. */
export class ChainRejectedError extends Error {
  constructor(readonly reason: string) {
    super("Payment blocked by the wallet's on-chain limit");
    this.name = "ChainRejectedError";
  }
}

/** We paid (or tried to) but the seller did not accept it. */
export class PaymentFailedError extends Error {
  constructor(readonly reason: string) {
    super(
      reason.includes("fee_exceeds_maximum")
        ? "The Stellar network fee for this payment is above the safety ceiling the seller's facilitator pays. No money moved; try again when network fees are lower."
        : `Payment not accepted by the seller: ${reason}`,
    );
    this.name = "PaymentFailedError";
  }
}

const CHAIN_REJECTION = /Error\(Auth, InvalidAction\)|SpendingLimitExceeded|#3221|Error\(Contract, #322\d\)/;

export function isChainRejection(err: unknown): boolean {
  return CHAIN_REJECTION.test(String((err as Error)?.message ?? err));
}
