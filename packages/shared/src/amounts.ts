// Token amounts: human strings at the edges, bigint base units inside. No floats.

const AMOUNT_RE = /^(0|[1-9]\d*)(?:\.(\d+))?$/;

/** "2.5" -> 25000000n (7 decimals by default). Throws on negatives, junk, or too many decimals. */
export function toBaseUnits(amount: string, decimals = 7): bigint {
  const m = AMOUNT_RE.exec(amount);
  if (!m) throw new Error(`Invalid amount: ${JSON.stringify(amount)}`);
  const [, whole, frac = ""] = m;
  if (frac.length > decimals) {
    throw new Error(`Amount ${amount} has more than ${decimals} decimal places`);
  }
  return BigInt(whole + frac.padEnd(decimals, "0"));
}

/** 15000000n -> "1.5". */
export function fromBaseUnits(units: bigint, decimals = 7): string {
  const negative = units < 0n;
  const digits = (negative ? -units : units).toString().padStart(decimals + 1, "0");
  const whole = digits.slice(0, -decimals);
  const frac = digits.slice(-decimals).replace(/0+$/, "");
  return (negative ? "-" : "") + (frac ? `${whole}.${frac}` : whole);
}
