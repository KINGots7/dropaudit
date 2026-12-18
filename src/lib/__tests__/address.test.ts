import { describe, expect, it } from "vitest";
import { normalizeAddress } from "../address";

const AIRDROP = "0xA0b937D5c8E32a80E3a8ed4227CD020221544ee6";

describe("normalizeAddress", () => {
  it("accepts a valid EIP-55 checksummed address", () => {
    const n = normalizeAddress(AIRDROP);
    expect(n.valid).toBe(true);
    expect(n.checksum).toBe(AIRDROP);
    expect(n.normalized).toBe(AIRDROP.toLowerCase());
  });

  it("recovers the checksum from an all-lowercase address", () => {
    const n = normalizeAddress(AIRDROP.toLowerCase());
    expect(n.valid).toBe(true);
    expect(n.checksum).toBe(AIRDROP);
    expect(n.normalized).toBe(AIRDROP.toLowerCase());
  });

  it("rejects a wrong-case checksum", () => {
    // Flip the case of the first hex nibble while keeping mixed case —
    // this must fail EIP-55 checksum validation.
    const bad = "0xa0B937D5c8E32a80E3a8ed4227CD020221544ee6";
    expect(normalizeAddress(bad).valid).toBe(false);
  });

  it("rejects malformed addresses", () => {
    expect(normalizeAddress("0x1234").valid).toBe(false);
    expect(normalizeAddress("not-an-address").valid).toBe(false);
    expect(normalizeAddress("").valid).toBe(false);
    expect(
      normalizeAddress("0xA0b937D5c8E32a80E3a8ed4227CD020221544ee66").valid,
    ).toBe(false); // 41 hex chars
    expect(
      normalizeAddress("0xg0b937d5c8e32a80e3a8ed4227cd020221544ee6").valid,
    ).toBe(false); // non-hex character
  });

  it("normalizes a real Safe from the 2022 dataset (round-trips)", () => {
    const input = "0xa8bcf8cb0faee07016da353a74c733339ecbc483";
    const n = normalizeAddress(input);
    expect(n.valid).toBe(true);
    expect(n.normalized).toBe(input);
    // The checksum form must itself re-validate and be stable.
    const again = normalizeAddress(n.checksum);
    expect(again.valid).toBe(true);
    expect(again.checksum).toBe(n.checksum);
    expect(again.normalized).toBe(input);
  });
});
