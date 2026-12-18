/**
 * AllocDiff — exact BigInt 18-decimal fixed-point math.
 *
 * Every amount and delta in AllocDiff flows through this module.
 * There is ZERO floating-point arithmetic on amounts: parsing,
 * formatting, multiples and percentages all use BigInt integer math
 * against SCALE = 10^18.
 */

export const SCALE = 10n ** 18n;
const WEI6_TO_18 = 10n ** 12n;

/**
 * Parse a raw amount string into a scaled 18-decimal BigInt.
 *
 * - "tokens": decimal token amounts, e.g. "1121.6877878344833" (exact,
 *   no float). Trailing digits beyond 18 decimals are truncated.
 * - "wei18": raw base-10 wei integer strings for 18-decimal tokens
 *   (Merkle distributor JSON convention), e.g. "721874651720026044788".
 * - "wei6": raw integer strings for 6-decimal tokens, scaled up by 10^12.
 * - "auto": contains a decimal point → "tokens"; otherwise an integer
 *   with 19+ digits is treated as wei18, and shorter integers as whole
 *   token counts.
 *
 * Commas and underscores in numbers are tolerated.
 */
export function parseAmountToScaled(
  raw: string | number,
  mode: "tokens" | "wei18" | "wei6" | "auto",
): bigint {
  const rawStr = String(raw).trim();
  if (rawStr === "") throw new Error(`Empty amount`);

  const cleaned = rawStr.replace(/[,_]/g, "");
  let sign = 1n;
  let body = cleaned;
  if (body.startsWith("-")) {
    sign = -1n;
    body = body.slice(1);
  } else if (body.startsWith("+")) {
    body = body.slice(1);
  }

  const effectiveMode =
    mode === "auto"
      ? body.includes(".") || body.toLowerCase().includes("e")
        ? "tokens"
        : body.replace(/^0x/i, "").length >= 19
          ? "wei18"
          : "tokens"
      : mode;

  if (effectiveMode === "wei18") {
    if (!/^(0x[0-9a-f]+|[0-9]+)$/i.test(body)) {
      throw new Error(`Invalid wei18 amount: ${rawStr}`);
    }
    return sign * BigInt(body);
  }

  if (effectiveMode === "wei6") {
    if (!/^[0-9]+$/.test(body)) {
      throw new Error(`Invalid wei6 amount: ${rawStr}`);
    }
    return sign * BigInt(body) * WEI6_TO_18;
  }

  // tokens: exact decimal string parsing, no float ever.
  const m = /^([0-9]*)(?:\.([0-9]*))?$/.exec(body);
  if (!m || (m[1] === "" && (m[2] === undefined || m[2] === ""))) {
    throw new Error(`Invalid token amount: ${rawStr}`);
  }
  const intPart = m[1] === "" ? "0" : m[1];
  const fracPart = (m[2] ?? "").slice(0, 18).padEnd(18, "0");
  return sign * (BigInt(intPart) * SCALE + BigInt(fracPart === "" ? "0" : fracPart));
}

function groupDigits(intStr: string): string {
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * Format a scaled BigInt as a human-readable token string with
 * thousands separators, e.g. "721.8747". Rounds the fractional part
 * to `maxDecimals` using exact integer math (round-half-up on the
 * digit after the last kept one). When `signed`, positive values are
 * prefixed with "+".
 */
export function formatScaled(
  value: bigint,
  maxDecimals = 4,
  signed = false,
): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;

  const keep = Math.max(0, Math.floor(maxDecimals));
  let intPart = abs / SCALE;
  let frac = abs % SCALE;

  if (keep < 18) {
    // Round half-up at the keep-th decimal using integer math.
    const divisor = 10n ** BigInt(18 - keep);
    const rem = frac % divisor;
    frac /= divisor;
    if (rem * 2n >= divisor) {
      frac += 1n;
      if (keep > 0 && frac >= 10n ** BigInt(keep)) {
        frac = 0n;
        intPart += 1n;
      } else if (keep === 0) {
        intPart += frac;
        frac = 0n;
      }
    }
  }

  const intStr = groupDigits(intPart.toString());
  let fracStr = "";
  if (keep > 0) {
    fracStr = frac.toString().padStart(keep, "0").replace(/0+$/, "");
  }

  const sign = negative ? "-" : signed ? "+" : "";
  return fracStr === "" ? `${sign}${intStr}` : `${sign}${intStr}.${fracStr}`;
}

/**
 * Exact multiple as "159.9x" (one decimal, integer math, half-up).
 * Returns "∞x" when the denominator is 0 and the numerator is positive,
 * and null when both are non-positive.
 */
export function calcMultiple(numerator: bigint, denominator: bigint): string | null {
  if (denominator === 0n) return numerator > 0n ? "∞x" : null;
  if (denominator < 0n || numerator <= 0n) return null;
  const scaled = numerator * 10n;
  const q = scaled / denominator;
  const r = scaled % denominator;
  const rounded = q + (r * 2n >= denominator ? 1n : 0n);
  return `${rounded / 10n}.${rounded % 10n}x`;
}

/**
 * Percentage delta as "-35.0%" / "+12.5%" (one decimal, integer math).
 * Returns "n/a" when the base is zero.
 */
export function calcPercentDelta(delta: bigint, base: bigint): string {
  if (base === 0n) return "n/a";
  const sign = delta > 0n ? "+" : delta < 0n ? "-" : "";
  const a = delta < 0n ? -delta : delta;
  const scaled = a * 1000n;
  const q = scaled / base;
  return `${sign}${q / 10n}.${q % 10n}%`;
}
