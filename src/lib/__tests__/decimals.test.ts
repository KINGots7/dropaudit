import { describe, expect, it } from "vitest";
import {
  SCALE,
  calcMultiple,
  calcPercentDelta,
  formatScaled,
  parseAmountToScaled,
} from "../decimals";

describe("parseAmountToScaled", () => {
  it("parses token decimals exactly with zero floating point", () => {
    // 1121.6877878344833 SAFE — a real 2022 airdrop allocation.
    expect(parseAmountToScaled("1121.6877878344833", "tokens")).toBe(
      1121n * SCALE + 6877878344833n * 10n ** 5n,
    );
    expect(parseAmountToScaled("0.000000000000000001", "tokens")).toBe(1n);
    expect(parseAmountToScaled("1", "tokens")).toBe(SCALE);
    expect(parseAmountToScaled("0", "tokens")).toBe(0n);
  });

  it("parses real Blockscout wei totals as wei18", () => {
    expect(parseAmountToScaled("721874651720026044788", "wei18")).toBe(
      721874651720026044788n,
    );
    expect(parseAmountToScaled("721.874651720026044788", "tokens")).toBe(
      parseAmountToScaled("721874651720026044788", "wei18"),
    );
  });

  it("scales 6-decimal wei correctly", () => {
    // 1,500,000 base units at 6 decimals = 1.5 tokens = 1.5 × 10^18.
    expect(parseAmountToScaled("1500000", "wei6")).toBe((15n * SCALE) / 10n);
  });

  it("auto-detects decimal points, large integers and small integers", () => {
    expect(parseAmountToScaled("12.5", "auto")).toBe(parseAmountToScaled("12.5", "tokens"));
    expect(parseAmountToScaled("721874651720026044788", "auto")).toBe(
      parseAmountToScaled("721874651720026044788", "wei18"),
    );
    expect(parseAmountToScaled("42", "auto")).toBe(42n * SCALE);
  });

  it("tolerates commas and rejects garbage", () => {
    expect(parseAmountToScaled("1,121.5", "tokens")).toBe(1121500000000000000000n);
    expect(() => parseAmountToScaled("abc", "tokens")).toThrow();
    expect(() => parseAmountToScaled("", "tokens")).toThrow();
    expect(() => parseAmountToScaled("1.2.3", "tokens")).toThrow();
  });
});

describe("formatScaled", () => {
  it("formats with thousands separators and rounds exactly", () => {
    expect(formatScaled(parseAmountToScaled("1121.6877878344833", "tokens"), 4)).toBe(
      "1,121.6878",
    );
    expect(formatScaled(parseAmountToScaled("1121.6877878344833", "tokens"), 18)).toBe(
      "1,121.6877878344833",
    );
    expect(formatScaled(parseAmountToScaled("1000000", "tokens"), 2)).toBe("1,000,000");
    expect(formatScaled(parseAmountToScaled("340869.238558799271193338", "tokens"), 18)).toBe(
      "340,869.238558799271193338",
    );
  });

  it("handles signs and integer carry on rounding", () => {
    expect(formatScaled(-5n * SCALE, 2, true)).toBe("-5");
    expect(formatScaled(5n * SCALE, 2, true)).toBe("+5");
    expect(formatScaled(-5n * SCALE, 2, false)).toBe("-5");
    // 1999.999999999999999999 rounds up to 2,000 at 2 decimals.
    expect(formatScaled(1999999999999999999999n, 2)).toBe("2,000");
    expect(formatScaled(0n, 2)).toBe("0");
  });

  it("strips trailing zero decimals", () => {
    expect(formatScaled(parseAmountToScaled("100.743", "tokens"), 18)).toBe("100.743");
    expect(formatScaled(parseAmountToScaled("100.500", "tokens"), 4)).toBe("100.5");
  });
});

describe("calcMultiple", () => {
  it("computes exact one-decimal multiples with integer math", () => {
    expect(calcMultiple(1599n, 10n)).toBe("159.9x");
    expect(calcMultiple(15995n, 100n)).toBe("160.0x"); // round-half-up
    expect(calcMultiple(771n * 10n, 10n)).toBe("771.0x");
  });

  it("handles degenerate denominators", () => {
    expect(calcMultiple(5n, 0n)).toBe("∞x");
    expect(calcMultiple(0n, 5n)).toBeNull();
    expect(calcMultiple(5n, -1n)).toBeNull();
  });
});

describe("calcPercentDelta", () => {
  it("computes signed one-decimal percentages", () => {
    expect(calcPercentDelta(-35n, 100n)).toBe("-35.0%");
    expect(calcPercentDelta(125n, 1000n)).toBe("+12.5%");
    expect(calcPercentDelta(0n, 5n)).toBe("0.0%");
    expect(calcPercentDelta(-1n, 0n)).toBe("n/a");
  });
});
